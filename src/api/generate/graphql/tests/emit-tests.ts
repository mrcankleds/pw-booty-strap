// Renders the generated tests of a GraphQL API, and the `test-data.ts` that users edit.

import { capitalised, listOf } from '../../../../lib/values/index.ts';
import {
    getNamedType,
    type GraphQLField,
    type GraphQLObjectType,
    type GraphQLSchema,
} from 'graphql';
import type { IApiTestKinds } from '../../../../define-config.ts';
import { GENERATED_MARKER, keyOf, literal, quote } from '../../../../generate/index.ts';
import { apiConstantOf } from '../../output/emit-text.ts';
import { fieldsIn, isComposite } from '../emit-schema.ts';
import { sampleArguments, wrongArguments, type TEffect } from './sample-arguments.ts';
import { NAME_ONLY, sampleSelection } from './sample-selection.ts';

/** What the generated tests of one GraphQL API are rendered from. */
export interface IGraphqlTestInput {
    /** The API's slug. */
    readonly slug: string;
    /** The schema. */
    readonly schema: GraphQLSchema;
    /**
     * Whether the config keeps a kind of test.
     *
     * @param kind - The kind.
     * @returns `false` when it is left out.
     */
    readonly writes: (kind: keyof IApiTestKinds) => boolean;
    /** Where the other files are, as import paths from the folder of the tests. */
    readonly imports: {
        /** The API's own generated client. */
        readonly client: string;
        /** The project's identities, when it has any. */
        readonly identities: string | undefined;
        /** The registry, which exports `test` and `expect`. */
        readonly registry: string;
        /** The user's values. */
        readonly testData: string;
    };
    /** Where users find the file with their values, relative to the project. */
    readonly testDataPath: string;
}

/** What a failed test says about values that were not refused, as source text. */
const WRONG_REFUSED = `\`\${JSON.stringify(wrong)} should be refused\``;

/** What a failed test says about a person who was not refused, as source text. */
const PERSON_REFUSED = `\`\${person.name} should be refused\``;

/** Whether to read or to change something. */
type TKind = 'mutation' | 'query';

/** A query or a mutation. */
type TField = GraphQLField<unknown, unknown>;

/**
 * Renders the lines that every generated file starts with.
 *
 * @param input - The API.
 * @returns The lines.
 */
function header(input: IGraphqlTestInput): readonly string[] {
    return [
        GENERATED_MARKER,
        `// Regenerate with \`pw-booty-strap generate-api\`. Change values in ${input.testDataPath}.`,
        '',
    ];
}

/**
 * Names the function in `data.ts` that makes the arguments of a query or a mutation.
 *
 * @param kind - Which of the two.
 * @param field - The field.
 * @returns The name, such as `reviewQueryArgs`.
 */
function argsName(kind: TKind, field: TField): string {
    return `${field.name}${capitalised(kind)}Args`;
}

/**
 * Finds out what a query or a mutation does, for its tag and for what its tests may use.
 *
 * @param kind - Which of the two.
 * @param name - Its name, such as `createReview`.
 * @returns What it does. The name of a mutation that does not say, or that says `createOrUpdate`, counts
 * as a change.
 */
function effectOf(kind: TKind, name: string): TEffect {
    if (kind === 'query') {
        return 'read';
    }
    if (/^(?:add|create|insert)(?![a-z]|Or[A-Z])|(?:Create|Add)$/u.test(name)) {
        return 'create';
    }
    return /^(?:delete|destroy|remove)(?![a-z])|(?:Delete|Remove)$/u.test(name)
        ? 'delete'
        : 'update';
}

/**
 * Lists the fields of the queries or the mutations.
 *
 * @param type - The type that has them, if the schema has one.
 * @returns The fields that are not deprecated.
 */
function testedFields(type: GraphQLObjectType | null | undefined): readonly TField[] {
    return type
        ? fieldsIn(type).filter(({ deprecationReason }) => (deprecationReason ?? '') === '')
        : [];
}

/**
 * Renders `data.ts`: the values that the tests use.
 *
 * @param input - The API.
 * @returns The file content.
 */
function renderData(input: IGraphqlTestInput): string {
    const { slug, schema, imports } = input;
    const constant = apiConstantOf(slug);
    const { identities } = imports;
    const makers = (['query', 'mutation'] as const).flatMap((kind) =>
        testedFields(kind === 'query' ? schema.getQueryType() : schema.getMutationType())
            .filter(({ args }) => args.length > 0)
            .flatMap((field) => {
                const { code, needs } = sampleArguments({
                    schema,
                    slug,
                    field,
                    effect: effectOf(kind, field.name),
                });
                const missing = [...needs].map(
                    ([path, find]) => `    ${keyOf(path)}: ${find ?? 'undefined'},`,
                );
                const made = `DATA.args(${quote(kind)}, ${quote(field.name)}, () => (${code})`;
                return [
                    '',
                    `/** Arguments that ${kind} ${field.name} accepts. */`,
                    ...(missing.length === 0
                        ? [`export const ${argsName(kind, field)} = ${made});`]
                        : [
                              `export const ${argsName(kind, field)} = ${made}, {`,
                              ...missing,
                              '});',
                          ]),
                ];
            }),
    );
    const names = listOf(
        'GraphqlTestData',
        makers.some((line) => line.includes('uniqueText(')) && 'uniqueText',
    );
    return listOf(
        ...header(input),
        `import { ${names.join(', ')} } from 'pw-booty-strap/api';`,
        `import { ${constant} } from ${quote(imports.client)};`,
        `import { TEST_DATA } from ${quote(imports.testData)};`,
        identities !== undefined && `import { IDENTITIES } from ${quote(identities)};`,
        '',
        '/** Makes the values that the tests use, with yours over them. */',
        `export const DATA = new GraphqlTestData(${constant}, TEST_DATA${identities === undefined ? '' : ', IDENTITIES'});`,
        ...makers,
        '',
    ).join('\n');
}

/** Writes the tests of one query or mutation. */
class FieldTests {
    /** The API. */
    readonly #input: IGraphqlTestInput;
    /** Whether it is a query or a mutation. */
    readonly #kind: TKind;
    /** The query or mutation. */
    readonly #field: TField;

    /**
     * Prepares the tests.
     *
     * @param input - The API.
     * @param kind - Whether it is a query or a mutation.
     * @param field - The query or mutation.
     */
    public constructor(input: IGraphqlTestInput, kind: TKind, field: TField) {
        this.#input = input;
        this.#kind = kind;
        this.#field = field;
    }

    /**
     * Writes the tests.
     *
     * @returns Their lines.
     */
    public render(): readonly string[] {
        const { writes } = this.#input;
        return listOf(
            ...this.#works(),
            writes('brokenValues') && this.#refusesWrongValues(),
            writes('permissions') && this.#permissions(),
            writes('noSignIn') && this.#refusesStrangers(),
        );
    }

    /**
     * What a title starts with.
     *
     * @returns The kind and the name, such as `query review`.
     */
    get #label(): string {
        return `${this.#kind} ${this.#field.name}`;
    }

    /**
     * Writes the call.
     *
     * @param client - The client that sends it.
     * @param member - `.raw`, or nothing.
     * @param inputs - What it is given.
     * @returns The call as source text.
     */
    #call(client: string, member: string, inputs: readonly (string | undefined)[]): string {
        const given = inputs.filter((value) => value !== undefined).join(', ');
        return `await ${client}.${this.#input.slug}.${this.#label.replace(' ', '.')}${member}(${given})`;
    }

    /**
     * Writes what to ask for.
     *
     * @param isFull - Whether the answer matters: for a mutation, it holds what to take back.
     * @returns The selection as source text, or `undefined` when the field has none.
     */
    #selection(isFull: boolean): string | undefined {
        const named = getNamedType(this.#field.type);
        if (!isComposite(named)) {
            return undefined;
        }
        return literal(
            isFull || this.#kind === 'mutation'
                ? sampleSelection(this.#input.schema, named)
                : NAME_ONLY,
        );
    }

    /**
     * Writes the line that makes the arguments.
     *
     * @returns The line and an empty one, or none when there are no arguments.
     */
    get #arrange(): readonly string[] {
        return this.#field.args.length === 0
            ? []
            : [`const args = await ${argsName(this.#kind, this.#field)}({ api });`, ''];
    }

    /**
     * Names the variable with the arguments.
     *
     * @returns The name, or `undefined` when there are none.
     */
    get #args(): string | undefined {
        return this.#field.args.length === 0 ? undefined : 'args';
    }

    /**
     * Writes the line that skips a mutation which nothing takes back.
     *
     * @returns The line, or none for a query.
     */
    get #guard(): readonly string[] {
        return this.#kind === 'query' ? [] : [`DATA.skipUnlessUndone(${quote(this.#field.name)});`];
    }

    /**
     * Writes the line that has a mutation taken back after the test.
     *
     * @param answer - The source text of what it gave.
     * @returns The line, or none for a query.
     */
    #takeBack(answer: string): readonly string[] {
        return this.#kind === 'query'
            ? []
            : [`DATA.takeBack(${quote(this.#field.name)}, ${answer}, { api });`];
    }

    /**
     * Writes one test.
     *
     * @param title - Its title as source text.
     * @param tags - Its tags as source text.
     * @param fixtures - The fixtures that it uses.
     * @param steps - Its statements. An empty one separates two steps.
     * @returns The lines.
     */
    #test(
        title: string,
        tags: readonly string[],
        fixtures: string,
        steps: readonly string[],
    ): readonly string[] {
        const crudTag = `TAGS.crud.${effectOf(this.#kind, this.#field.name)}`;
        const given = [quote(this.#kind), quote(this.#field.name), crudTag, ...tags].join(', ');
        return [
            `test(${title}, { tag: DATA.tags(${given}) }, async (${fixtures}) => {`,
            ...steps.map((step) => (step === '' ? '' : `    ${step}`)),
            '});',
            '',
        ];
    }

    /**
     * Writes the test that it answers.
     *
     * @returns The lines.
     */
    #works(): readonly string[] {
        const call = this.#call('api', '', [this.#args, this.#selection(true)]);
        const tags = this.#kind === 'query' ? ['TAGS.run.smoke', 'TAGS.run.noChanges'] : [];
        return this.#test(quote(`${this.#label} is answered`), tags, '{ api }', [
            ...this.#guard,
            ...this.#arrange,
            `const answer = ${call};`,
            ...this.#takeBack('answer'),
            '',
            'expect(answer).toBeDefined();',
        ]);
    }

    /**
     * Writes the test that arguments of a wrong type are refused. GraphQL checks them before it runs
     * anything, so nothing has to exist and nothing changes.
     *
     * @returns The lines, or none when no argument has a type to break.
     */
    #refusesWrongValues(): readonly string[] {
        const wrong = [...wrongArguments(this.#field)].map(
            ([name, value]) => `{ ${keyOf(name)}: ${value} }`,
        );
        if (wrong.length === 0) {
            return [];
        }
        const call = this.#call('api', '.raw', ['wrong', this.#selection(false)]);
        return this.#test(
            quote(`${this.#label} refuses arguments of a wrong type`),
            ['TAGS.check.negative'],
            '{ api }',
            [
                `for (const wrong of [${wrong.join(', ')}]) {`,
                `    const answer = ${call};`,
                `    expect(DATA.wasInvalid(answer), ${WRONG_REFUSED}).toBe(true);`,
                '}',
            ],
        );
    }

    /**
     * Writes the tests of who may use it, which run for the people in `permissions`.
     *
     * @returns The lines.
     */
    #permissions(): readonly string[] {
        if (this.#input.imports.identities === undefined) {
            return [];
        }
        const call = this.#call('apiAs(person.name)', '.raw', [
            this.#args,
            this.#selection(false),
            'person.options',
        ]);
        const taken = this.#takeBack(`answer.data?.[${quote(this.#field.name)}]`);
        const loops = [
            {
                who: 'allowed',
                guard: this.#guard,
                tags: ['TAGS.security.auth'],
                check: 'expect(DATA.problems(answer)).toEqual([]);',
            },
            {
                who: 'refused',
                guard: [],
                tags: ['TAGS.check.negative', 'TAGS.security.auth'],
                check: `expect(DATA.keptOut(answer), ${PERSON_REFUSED}).toBe(true);`,
            },
        ];
        return loops.flatMap(({ who, guard, tags, check }) => [
            `for (const person of DATA.${who}(${quote(this.#kind)}, ${quote(this.#field.name)})) {`,
            ...this.#test(
                `\`${this.#label} as \${person.title} is ${who}\``,
                tags,
                this.#arrange.length + taken.length === 0 ? '{ apiAs }' : '{ api, apiAs }',
                [...guard, ...this.#arrange, `const answer = ${call};`, ...taken, '', check],
            )
                .slice(0, -1)
                .map((line) => (line === '' ? '' : `    ${line}`)),
            '}',
            '',
        ]);
    }

    /**
     * Writes the test that somebody without a sign-in is refused, which runs with `permissions`.
     *
     * @returns The lines.
     */
    #refusesStrangers(): readonly string[] {
        if (this.#input.imports.identities === undefined) {
            return [];
        }
        const call = this.#call('api', '.raw', [
            this.#args,
            this.#selection(false),
            '{ anonymous: true }',
        ]);
        return [
            `if (DATA.needsSignIn(${quote(this.#kind)}, ${quote(this.#field.name)})) {`,
            ...this.#test(
                quote(`${this.#label} without a sign-in is refused`),
                ['TAGS.check.negative', 'TAGS.security.auth'],
                '{ api }',
                [
                    ...this.#arrange,
                    `const answer = ${call};`,
                    ...this.#takeBack(`answer.data?.[${quote(this.#field.name)}]`),
                    '',
                    'expect(DATA.keptOut(answer)).toBe(true);',
                ],
            )
                .slice(0, -1)
                .map((line) => (line === '' ? '' : `    ${line}`)),
            '}',
            '',
        ];
    }
}

/**
 * Renders the tests of every query or every mutation.
 *
 * @param input - The API.
 * @param kind - Which of the two.
 * @param fields - The queries or mutations.
 * @returns The file content.
 */
function renderSpec(input: IGraphqlTestInput, kind: TKind, fields: readonly TField[]): string {
    const plural = kind === 'query' ? 'queries' : 'mutations';
    const body = fields.flatMap((field) => new FieldTests(input, kind, field).render());
    const used = fields
        .map((field) => argsName(kind, field))
        .filter((name) => body.some((line) => line.includes(`${name}(`)));
    return [
        ...header(input),
        "import { TAGS } from 'pw-booty-strap';",
        `import { expect, test } from ${quote(input.imports.registry)};`,
        `import { ${['DATA', ...used].join(', ')} } from './data.js';`,
        '',
        `test.describe(${quote(`${input.slug} ${plural}`)}, () => {`,
        '    test.beforeEach(() => {',
        '        DATA.skipListed();',
        '    });',
        '    test.afterEach(async () => {',
        '        await DATA.tidyUp();',
        '    });',
        '',
        ...body.slice(0, -1).map((line) => (line === '' ? '' : `    ${line}`)),
        '});',
        '',
    ].join('\n');
}

/**
 * Renders the generated tests of a GraphQL API.
 *
 * @param input - The API.
 * @returns The content of each file, by its name.
 *
 * @internal
 */
export function renderGraphqlTests(input: IGraphqlTestInput): ReadonlyMap<string, string> {
    const queries = testedFields(input.schema.getQueryType());
    const mutations = testedFields(input.schema.getMutationType());
    return new Map([
        ['data.ts', renderData(input)],
        ...(queries.length === 0
            ? []
            : [['queries.spec.ts', renderSpec(input, 'query', queries)] as const]),
        ...(mutations.length === 0
            ? []
            : [['mutations.spec.ts', renderSpec(input, 'mutation', mutations)] as const]),
    ]);
}

/**
 * Renders `test-data.ts` of a GraphQL API, created once for the user to fill in.
 *
 * @param slug - The API's slug.
 * @returns The file content.
 *
 * @internal
 */
export function renderGraphqlTestData(slug: string): string {
    return [
        '// Created once by pw-booty-strap. It is yours to edit and is never overwritten.',
        `// The generated tests of the ${slug} API use these values instead of those from its schema.`,
        "import type { IGraphqlTestData } from 'pw-booty-strap/api';",
        "import type { test } from '../index.js';",
        '',
        '/** Your values, by query and mutation. A skipped test says what to add. */',
        `export const TEST_DATA: IGraphqlTestData<${quote(slug)}, typeof test> = {`,
        '    // query: { product: { args: { id: … } } },',
        `    // mutation: { createProduct: { undo: async ({ api, id }) => api.${slug}.mutation.deleteProduct({ id }) } },`,
        '};',
        '',
    ].join('\n');
}
