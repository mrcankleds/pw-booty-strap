import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { resolvePointer, type TJsonObject } from '../../../spec/json.ts';
import { loadSpec } from '../../../spec/load.ts';
import { normaliseSpec, type INormalisedSpec } from '../normalise.ts';

const FIXTURES = fileURLToPath(
    new URL('../../../../../../tests/api/fixtures/v32/', import.meta.url),
);
const OPTIONS = { requireBodies: true, requireResponseFields: false } as const;
const ADD_BOOK = '#/paths/~1books/post';

/** Normalises a document with some paths and components. */
function normalise(paths: TJsonObject, components: TJsonObject = {}): INormalisedSpec {
    return normaliseSpec({ openapi: '3.2.0', paths, components }, '3.1', OPTIONS);
}

describe('an OpenAPI 3.2 document', () => {
    test('has shared media types where they are used, also from another file', async () => {
        const loaded = await loadSpec('books', `${FIXTURES}openapi.yaml`, {
            cwd: FIXTURES,
            offline: true,
        });
        const { document } = normaliseSpec(loaded.document, '3.1', OPTIONS).spec;
        expect(
            resolvePointer(
                document,
                `${ADD_BOOK}/requestBody/content/application~1json/schema/$ref`,
            ),
        ).toBe('#/components/schemas/Book');
        expect(
            resolvePointer(
                document,
                `${ADD_BOOK}/responses/201/content/application~1json/schema/required`,
            ),
        ).toEqual(['title']);
    });

    test('keeps the references of a schema property called content', () => {
        const content = { items: { $ref: '#/components/schemas/Page' } };
        const { document } = normalise(
            {},
            { schemas: { Book: { properties: { content } }, Page: { type: 'string' } } },
        ).spec;
        expect(
            resolvePointer(document, '#/components/schemas/Book/properties/content/items'),
        ).toEqual(content.items);
    });

    test.each([
        ['loops', { $ref: '#/components/mediaTypes/A' }],
        ['points at nothing', { $ref: '#/components/mediaTypes/B' }],
    ])('leaves a media type alone when its reference %s', (_kind, reference) => {
        const content = { 'application/json': { $ref: '#/components/mediaTypes/A' } };
        const get = { responses: { 200: { content } } };
        const { document } = normalise({ '/a': { get } }, { mediaTypes: { A: reference } }).spec;
        expect(resolvePointer(document, '#/paths/~1a/get/responses/200/content')).toEqual(content);
    });

    test('leaves out the methods that cannot be sent, with a warning for each', () => {
        const {
            spec: { document },
            warnings,
        } = normalise({
            '/books': {
                get: { responses: {} },
                query: { responses: {} },
                additionalOperations: { COPY: { responses: {} }, LINK: { responses: {} } },
            },
        });
        const path = resolvePointer(document, '#/paths/~1books');
        expect(path).toEqual({ get: expect.anything() as unknown });
        expect(warnings).toEqual(
            ['QUERY', 'COPY', 'LINK'].map(
                (method) =>
                    `${method} /books is left out: the client cannot send ${method} requests.`,
            ),
        );
    });

    test('leaves out a parameter that is the whole query string', () => {
        const page = { name: 'page', in: 'header' };
        const parameters = [page, { $ref: '#/components/parameters/Filter' }];
        const {
            spec: { document },
            warnings,
        } = normalise(
            { '/books': { parameters, get: { responses: {} }, delete: { responses: {} } } },
            { parameters: { Filter: { name: 'filter', in: 'querystring' } } },
        );
        expect(resolvePointer(document, '#/paths/~1books/parameters')).toEqual([page]);
        expect(warnings).toHaveLength(2);
        expect(warnings[0]).toContain('GET /books: the parameter "filter" is left out.');
    });

    test('leaves out only the operation that needs the whole query string', () => {
        const parameters = [{ name: 'filter', in: 'querystring', required: true }];
        const {
            spec: { document },
            warnings,
        } = normalise({
            '/books': { get: { parameters, responses: {} }, post: { responses: {} } },
        });
        expect(resolvePointer(document, '#/paths/~1books/get')).toBeUndefined();
        expect(resolvePointer(document, '#/paths/~1books/post')).toBeDefined();
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('GET /books is left out: it needs "filter"');
    });
});
