import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { buildSchema, type GraphQLSchema } from 'graphql';
import { renderGraphqlTestData, renderGraphqlTests } from './index.ts';

const LIBRARY = buildSchema(
    readFileSync(
        new URL('../../../../../tests/api/fixtures/library.graphql', import.meta.url),
        'utf8',
    ),
    { assumeValidSDL: true },
);
const IMPORTS = {
    client: '../api/library/index.js',
    identities: '../identities.js',
    registry: '../api/index.js',
    testData: '../api/library/test-data.js',
};

/** Renders the tests of a schema, and gives a file. */
const render = (file: string, schema: GraphQLSchema = LIBRARY, left?: string): string =>
    renderGraphqlTests({
        slug: 'library',
        schema,
        writes: (kind) => kind !== left,
        imports: IMPORTS,
        testDataPath: 'tests/api/library/test-data.ts',
    }).get(file) ?? '';

/** The part of `data.ts` for one query or mutation. */
const argumentsOf = (name: string, schema?: GraphQLSchema): string =>
    render('data.ts', schema)
        .split('/** ')
        .find((part) => part.includes(`${name} accepts`)) ?? '';

describe('the arguments of the tests', () => {
    test('are the required ones, with a valid value each', () => {
        const added = argumentsOf('addBook');
        expect(added).toMatch(/title: uniqueText\('.+'\)/u);
        expect(added).toContain("kind: 'BOOK'");
        expect(added).toMatch(/contactEmail: .*@example\.com/u);
        expect(added).toMatch(/added: '\d{4}-\d\d-\d\dT/u);
        expect(argumentsOf('page')).toContain('() => ({})');
    });

    test('hold the first field of an input that takes exactly one', () => {
        expect(argumentsOf('person')).toMatch(/which: \{ name: [^,]+ \}/u);
    });

    test('find an identifier in a page of a list', () => {
        expect(argumentsOf('query media')).toContain(
            'id: async ({ api }) => (await api.library.query.page({}, { nodes: { id: true } }))?.nodes?.[0]?.id,',
        );
    });

    test('find an identifier in a list, and in the edges of a page', () => {
        const schema = buildSchema(`
            type Pet { id: ID! }
            type Toy { id: ID! }
            type Edge { node: Toy }
            type Toys { edges: [Edge] }
            type Query { pets: [Pet!]! toys(first: Int): Toys pet(id: ID!): Pet play(petId: ID!, toy_id: ID!): Int }
        `);
        expect(argumentsOf('query pet', schema)).toContain(
            '(await api.library.query.pets({ id: true }))?.[0]?.id',
        );
        expect(argumentsOf('query play', schema)).toContain(
            'toy_id: async ({ api }) => (await api.library.query.toys({}, { edges: { node: { id: true } } }))?.edges?.[0]?.node?.id,',
        );
    });

    test('of a mutation never name a record that the test did not make', () => {
        const schema = buildSchema(`
            type Pet { id: ID! }
            type Query { pets: [Pet!]! }
            type Mutation {
                createToy(petId: ID!): Int
                createPet(id: ID!): Pet
                deletePet(id: ID!): Pet
                removePet(petId: ID!): Pet
                sellPet(petId: ID!): Pet
                addressDelete(petId: ID!): Pet
                createOrUpdatePet(petId: ID!): Pet
            }
        `);
        // What a new toy belongs to is only read.
        expect(argumentsOf('mutation createToy', schema)).toContain('petId: async');
        for (const name of [
            'createPet',
            'deletePet',
            'removePet',
            'sellPet',
            'addressDelete',
            'createOrUpdatePet',
        ]) {
            expect(argumentsOf(`mutation ${name}`, schema)).toMatch(/(?:id|petId): undefined,/u);
        }
        expect(render('mutations.spec.ts', schema)).toContain("'addressDelete', TAGS.crud.delete");
    });

    test('name what the schema does not say enough about', () => {
        expect(argumentsOf('addBook')).toContain("'input.ownerId': undefined,");
        expect(argumentsOf('archive')).toContain('ids: undefined,');
        expect(argumentsOf('pay')).toContain('amount: undefined,');
        expect(argumentsOf('removeBook')).toContain('id: undefined,');
    });

    test('stop at an input that holds itself', () => {
        const schema = buildSchema(`
            input Loop { again: Loop!, text: String! }
            type Query { loop(loop: Loop!): Int }
        `);
        expect(argumentsOf('query loop', schema)).toMatch(/loop: \{ text: .+ \}/u);
    });

    test('are of a type that the scalar takes', () => {
        const schema = buildSchema(`
            scalar BigInt
            type Query { find(size: BigInt!, homeUrl: String!, isNew: Boolean!, tags: [String!]!): Int }
        `);
        const text = argumentsOf('query find', schema);
        expect(text).toContain('size: 1');
        expect(text).toContain('isNew: true');
        expect(text).toMatch(/homeUrl: .*https:/u);
        expect(text).toMatch(/tags: \[.+\]/u);
    });
});

describe('the tests', () => {
    test('ask for the simple fields, and for each member of a union', () => {
        const queries = render('queries.spec.ts');
        expect(queries).toContain('query.count()');
        expect(queries).toMatch(/\$on: \{ Book: \{ id: true/u);
        expect(queries).not.toContain("'old'");
    });

    test('break arguments of every type that the server has to check', () => {
        const mutations = render('mutations.spec.ts');
        expect(mutations).toContain("[{ input: 'wrong' }]");
        expect(mutations).toContain('[{ id: { wrong: true } }]');
        // Only the server knows what `Money` is.
        expect(mutations).not.toContain('mutation pay refuses arguments');
    });

    test.each([
        ['brokenValues', 'refuses arguments'],
        ['permissions', 'person.title'],
        ['noSignIn', 'without a sign-in'],
    ])('leave out %s when the config does', (kind, text) => {
        expect(render('mutations.spec.ts')).toContain(text);
        expect(render('mutations.spec.ts', LIBRARY, kind)).not.toContain(text);
    });

    test('are tagged by what a mutation does', () => {
        const mutations = render('mutations.spec.ts');
        expect(mutations).toContain("'addBook', TAGS.crud.create");
        expect(mutations).toContain("'removeBook', TAGS.crud.delete");
        expect(mutations).toContain("'pay', TAGS.crud.update");
    });

    test('of a project without identities ask nobody else', () => {
        const input = {
            slug: 'library',
            schema: buildSchema('type Query { a: Int }'),
            writes: () => true,
            imports: { ...IMPORTS, identities: undefined },
            testDataPath: 'tests/api/library/test-data.ts',
        };
        const files = renderGraphqlTests(input);
        expect([...files.keys()]).toEqual(['data.ts', 'queries.spec.ts']);
        expect([...files.values()].join('\n')).not.toMatch(/IDENTITIES|apiAs|anonymous/u);
    });
});

test('test-data.ts starts with an example of each part', () => {
    expect(renderGraphqlTestData('library')).toContain(
        'api.library.mutation.deleteProduct({ id })',
    );
});
