import { describe, expect, test } from 'bun:test';
import type { TJsonObject } from '../spec/json.ts';
import { endpointOf, groupEndpoints, type IEndpointGrouping } from './endpoints.ts';
import { normaliseSpec } from './normalise/index.ts';
import { listOperations } from './operations/index.ts';

const OPTIONS = { requireBodies: true, requireResponseFields: false } as const;

/** A `200` response with a JSON body of the given schema. */
function ok(schema: object): object {
    return { responses: { '200': { content: { 'application/json': { schema } } } } };
}

/** A JSON request body of the given schema. */
function body(schema: object): object {
    return { requestBody: { content: { 'application/json': { schema } } } };
}

/** An array of objects with the given properties. */
function listOf(properties: object): object {
    return { type: 'array', items: { type: 'object', properties } };
}

/** Groups the endpoints of an OpenAPI 3.1 document with the given paths. */
function group(paths: object, components: object = {}): IEndpointGrouping {
    const input: TJsonObject = { openapi: '3.1.0', paths, components };
    const { document } = normaliseSpec(input, '3.1', OPTIONS);
    return groupEndpoints(document, '3.1', listOperations(document, '3.1'));
}

const NAME = { name: { type: 'string' } };

describe('endpointOf', () => {
    test.each([
        ['/users', '/users', false],
        ['/users/{id}', '/users', true],
        ['/users/{id}/', '/users/', true],
        ['/users/{id}/orders/{orderId}', '/users/{id}/orders', true],
        ['/users/{id}/activate', '/users/{id}/activate', false],
        ['/{id}', '/', true],
        ['/files/{name}.json', '/files/{name}.json', false],
    ])('%s belongs to %s', (path, endpoint, isItem) => {
        expect(endpointOf(path)).toEqual({ path: endpoint, isItem });
    });
});

describe('groupEndpoints', () => {
    test('puts an item path and its collection in one endpoint', () => {
        const { endpoints, warnings } = group({
            '/users': { get: ok(listOf(NAME)), post: { ...body({ type: 'object' }) } },
            '/users/{id}': { get: ok({ type: 'object' }), put: body({ type: 'object' }) },
        });
        expect(warnings).toEqual([]);
        expect(endpoints).toHaveLength(1);
        const [users] = endpoints;
        expect([...(users?.methods.keys() ?? [])]).toEqual(['get', 'post', 'put']);
        expect(users?.methods.get('get')?.collection?.path).toBe('/users');
        expect(users?.methods.get('get')?.item?.path).toBe('/users/{id}');
        expect(users?.list).toEqual({ query: [] });
    });

    test('keeps the first of two operations that would be the same call', () => {
        const { endpoints, warnings } = group({
            '/users/{id}': { get: { ...ok({}), operationId: 'byId' } },
            '/users/{name}': { get: { ...ok({}), operationId: 'byName' } },
        });
        expect(endpoints[0]?.methods.get('get')?.item?.id).toBe('byId');
        expect(warnings).toEqual([
            'endpoint "/users" uses GET /users/{id} for get(id); call byName for GET /users/{name}.',
        ]);
    });

    test('leaves out an item form that would look like a plain body', () => {
        const { endpoints, warnings } = group({
            '/tags': { post: body({ type: 'string' }) },
            '/tags/{id}': { post: body({ type: 'object' }) },
        });
        expect(endpoints[0]?.methods.get('post')?.item).toBeUndefined();
        expect(warnings[0]).toContain('endpoint "/tags" has no post(id)');
    });

    test('tells one thing from a collection', () => {
        const { endpoints } = group({
            '/settings': { get: ok({ type: 'object', properties: NAME }) },
            '/tags': { get: ok({ type: 'array', items: { type: 'string' } }) },
            '/users': { get: ok(listOf(NAME)) },
            '/unknown': { get: { responses: { '200': {} } } },
            '/jobs': { post: body({ type: 'object' }) },
        });
        expect(endpoints.map(({ path, isSingle }) => [path, isSingle])).toEqual([
            ['/settings', true],
            ['/tags', false],
            ['/users', false],
            ['/unknown', false],
            ['/jobs', false],
        ]);
        expect(endpoints.filter(({ list }) => list !== undefined).map(({ path }) => path)).toEqual([
            '/users',
        ]);
    });
});

describe('the list of an endpoint', () => {
    /** Reads the list of `/users`, whose `GET` answers with the given schema. */
    const listIn = (schema: object, others: object = {}): unknown =>
        group({ '/users': { get: ok(schema), ...others } }).endpoints[0]?.list;

    test('may be wrapped, when the name or the endpoint says that it is a collection', () => {
        const wrapped = (key: string): object => ({
            type: 'object',
            properties: { [key]: listOf(NAME), total: { type: 'integer' } },
        });
        expect(listIn(wrapped('users'))).toEqual({ key: 'users', query: [] });
        expect(listIn(wrapped('items'))).toEqual({ key: 'items', query: [] });
        // Without another sign of a collection, `people` may just be a part of one thing.
        expect(listIn(wrapped('people'))).toBeUndefined();
        expect(listIn(wrapped('people'), { post: body({}) })).toEqual({ key: 'people', query: [] });
    });

    test('is not guessed between several', () => {
        const { endpoints, warnings } = group({
            '/search': {
                get: ok({
                    type: 'object',
                    properties: { items: listOf(NAME), results: listOf(NAME) },
                }),
            },
        });
        expect(endpoints[0]?.list).toBeUndefined();
        expect(warnings).toEqual([
            'endpoint "/search" has no filterBy: its response has several lists (items, results).',
        ]);
    });

    test('is found through references, allOf, oneOf and null alternatives', () => {
        const components = {
            schemas: {
                Users: { anyOf: [{ $ref: '#/components/schemas/List' }, { type: 'null' }] },
                List: { type: ['array', 'null'], items: { $ref: '#/components/schemas/User' } },
                User: { allOf: [{ $ref: '#/components/schemas/Named' }] },
                Named: { type: 'object', properties: NAME },
                Loop: { $ref: '#/components/schemas/Loop' },
                Choice: {
                    type: 'array',
                    items: { oneOf: [{ $ref: '#/components/schemas/Named' }, { type: 'object' }] },
                },
            },
        };
        const { endpoints } = group(
            Object.fromEntries(
                ['Users', 'Loop', 'Choice'].map((name) => [
                    `/${name}`,
                    { get: ok({ $ref: `#/components/schemas/${name}` }) },
                ]),
            ),
            components,
        );
        expect(endpoints.map(({ list }) => list !== undefined)).toEqual([true, false, true]);
    });

    test('names only the query parameters that can carry a field', () => {
        const query = (name: string, schema: object): object => ({ in: 'query', name, schema });
        const item = {
            name: { type: ['string', 'null'] },
            age: { type: 'integer' },
            born: { type: 'string', format: 'date' },
            role: { type: 'string', enum: ['admin', 'reader'] },
            state: { type: 'string', enum: ['on', 'off'] },
            city: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
        };
        const { endpoints } = group({
            '/users': {
                get: {
                    ...ok(listOf(item)),
                    parameters: [
                        query('name', { type: 'string' }),
                        query('age', { type: 'string' }),
                        query('born', { type: 'string', format: 'date-time' }),
                        query('role', { type: 'string', enum: ['admin', 'reader', 'guest'] }),
                        query('state', { type: 'string', enum: ['on'] }),
                        query('city', { type: 'string', enum: ['Leeds'] }),
                        query('tags', { type: 'array', items: { type: 'string' } }),
                        query('page', { type: 'integer' }),
                        { in: 'header', name: 'name', schema: { type: 'string' } },
                    ],
                },
            },
        });
        expect(endpoints[0]?.list?.query).toEqual(['name', 'role']);
    });

    test('is read from an OpenAPI 2.0 document', () => {
        const { document } = normaliseSpec(
            {
                swagger: '2.0',
                paths: {
                    '/users': {
                        get: {
                            parameters: [{ in: 'query', name: 'name', type: 'string' }],
                            responses: { '200': { schema: listOf(NAME) } },
                        },
                    },
                },
            },
            '2.0',
            OPTIONS,
        );
        const { endpoints } = groupEndpoints(document, '2.0', listOperations(document, '2.0'));
        expect(endpoints[0]?.list).toEqual({ query: ['name'] });
    });
});

describe('normaliseSpec for endpoints', () => {
    test('keeps TRACE and the reserved id away from the client', () => {
        const input: TJsonObject = {
            openapi: '3.1.0',
            paths: { '/x': { get: { ...ok({}), operationId: 'endpoint' }, trace: ok({}) } },
        };
        const { document, warnings } = normaliseSpec(input, '3.1', OPTIONS);
        expect(listOperations(document, '3.1').map(({ id }) => id)).toEqual(['endpoint2']);
        expect(document).not.toHaveProperty(['paths', '/x', 'trace']);
        expect(warnings).toEqual([
            'TRACE /x is left out: fetch cannot send TRACE requests.',
            'Operation id "endpoint" is reserved; GET /x is now "endpoint2".',
        ]);
    });
});
