import { describe, expect, test } from 'bun:test';
import {
    answers,
    filesOf,
    idIn,
    json,
    NAMED,
    specOf,
    titlesOf,
    TOY,
    TOYS,
    type TPaths,
} from '../../testing/index.ts';

/** The path of one toy, which can be read, replaced and changed. */
const changing = (put: object = {}, patch: object = {}): TPaths => {
    const change = (operationId: string, own: object) => ({
        operationId,
        security: [{ token: [] }],
        requestBody: json(NAMED),
        responses: answers(200, TOY),
        ...own,
    });
    return {
        ...TOYS,
        '/toys/{id}': {
            ...idIn('id'),
            get: { operationId: 'getToy', responses: answers(200, TOY) },
            put: change('replaceToy', put),
            patch: change('changeToy', patch),
        },
    };
};

/** Lists the titles of the tests that change a toy. */
const changesIn = (paths: TPaths, file: string): readonly string[] =>
    titlesOf(specOf(paths, '/toys', file)).filter((title) => title.includes('/toys/{id}'));

describe('the tests of PUT and PATCH', () => {
    test('run in one loop when they are the same', () => {
        const spec = specOf(changing(), '/toys', 'access');
        expect(spec).toContain(
            [
                '    for (const { method, makeBody } of [',
                "        { method: 'put', makeBody: replacementToy },",
                "        { method: 'patch', makeBody: toyChanges },",
                '    ] as const) {',
            ].join('\n'),
        );
        expect(spec).toContain('const body = await makeBody({ api });');
        expect(spec).toContain('await toys[method].raw(id, body, { anonymous: true });');
        expect(spec).toContain('const toys = api.shop.endpoint(');
        expect(spec).toContain(
            "import { replacementToy, toyChanges, createToy } from './data.js';",
        );
        expect(changesIn(changing(), 'access')).toEqual([
            `\${method.toUpperCase()} /toys/{id} without a sign-in is refused`,
        ]);
    });

    test('give the loop the rows of each method, as a PATCH may leave out any field', () => {
        const spec = specOf(changing(), '/toys', 'validation');
        expect(spec).toContain('for (const { method, makeBody, broken } of [');
        expect(spec).toContain('makeBody: replacementToy, broken: { ...MISSING, ...BROKEN } },');
        expect(spec).toContain('makeBody: toyChanges, broken: BROKEN },');
        expect(spec).toContain('for (const [name, change] of Object.entries(broken)) {');
    });

    test('ask who may use each method, in a project with identities', () => {
        const files = filesOf(changing(), '/toys', '../../../identities.js');
        const spec = files.get('permissions.spec.ts') ?? '';
        expect(spec).toContain("for (const person of DATA.refused('/toys', method)) {");
        expect(spec).toContain('await theirs[method].raw(id, body, person.options);');
    });

    test('stay apart when the methods answer differently', () => {
        const paths = changing({ responses: answers(200, TOY) }, { responses: answers(204) });
        const files = filesOf(paths, '/toys', '../../../identities.js');
        const titles = titlesOf(files.get('permissions.spec.ts') ?? '');
        expect(titles).toContain(`PUT /toys/{id} as \${person.title} is allowed`);
        expect(titles).toContain(`PATCH /toys/{id} as \${person.title} is allowed`);
        // Everybody is refused in the same way, whatever a success looks like.
        expect(titles).toContain(
            `\${method.toUpperCase()} /toys/{id} as \${person.title} is refused`,
        );
    });

    test('stay apart when only one of them needs a sign-in', () => {
        expect(changesIn(changing({}, { security: [] }), 'access')).toEqual([
            'PUT /toys/{id} without a sign-in is refused',
        ]);
    });

    test('say what each method does with a record of its own', () => {
        const titles = changesIn(changing(), 'crud');
        expect(titles).toContain('PUT /toys/{id} replaces a toy');
        expect(titles).toContain('PATCH /toys/{id} changes a toy');
    });

    test('are not hidden by an endpoint with the name of a variable of the loop', () => {
        const { '/toys': own = {}, '/toys/{id}': item = {} } = changing();
        const spec = specOf({ '/method': own, '/method/{id}': item }, '/method', 'access');
        expect(spec).toContain("const endpoint = api.shop.endpoint('/method');");
        expect(spec).toContain('await endpoint[method].raw(id, body, { anonymous: true });');
    });
});

describe('the tags of a file', () => {
    test('are on the group when every test has them, and on the test when not', () => {
        const spec = specOf(changing(), '/toys', 'access');
        expect(spec).toContain(
            "test.describe('/toys access tests', { tag: DATA.tags('/toys', TAGS.check.negative, TAGS.security.auth) }, () => {",
        );
        expect(spec).toContain('is refused`, { tag: TAGS.crud.update }, async ({ api }) => {');
        const validation = specOf(changing(), '/toys', 'validation');
        expect(validation).toContain("{ tag: DATA.tags('/toys', TAGS.check.negative) }, () => {");
        expect(validation).toContain('{ tag: [TAGS.crud.update, TAGS.check.validation] }');
        expect(specOf(TOYS, '/toys')).toContain("{ tag: DATA.tags('/toys') }, () => {");
    });
});
