import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import type { TSpecVersion } from '../spec/detect-version.ts';
import { isRecord, resolvePointer, type TJsonObject } from '../spec/json.ts';
import { loadSpec } from '../spec/load.ts';
import { normaliseSpec, toCamelCase } from './normalise.ts';

const FIXTURES = fileURLToPath(new URL('../../../../tests/api/fixtures/', import.meta.url));
const OPTIONS = { requireBodies: true, requireResponseFields: false } as const;

/** Loads a fixture, bundled. */
async function fixture(name: string): Promise<TJsonObject> {
    return (await loadSpec('x', `${FIXTURES}${name}`, { cwd: FIXTURES, offline: true })).document;
}

/** Builds a minimal 3.0 document around some paths and schemas. */
function openApi(paths: TJsonObject, schemas: TJsonObject = {}): TJsonObject {
    return {
        openapi: '3.0.3',
        info: { title: 'T', version: '1' },
        paths,
        components: { schemas },
    };
}

/** Reads a value by JSON pointer. */
function at(document: TJsonObject, pointer: string): unknown {
    return resolvePointer(document, pointer);
}

describe('normaliseSpec', () => {
    test('never changes its input', async () => {
        const input = await fixture('openapi30.yaml');
        const before = structuredClone(input);
        normaliseSpec(input, '3.0', OPTIONS);
        expect(input).toEqual(before);
    });

    test('restores security schemes that the bundler hoisted into the schemas', async () => {
        const bundled = await fixture('v31/openapi.yaml');
        const { document } = normaliseSpec(bundled, '3.1', OPTIONS);
        expect(at(document, '#/components/securitySchemes/ApiKeyAuth')).toMatchObject({
            type: 'apiKey',
            name: 'X-API-Key',
        });
        expect(at(document, '#/components/securitySchemes/BearerAuth')).toMatchObject({
            scheme: 'bearer',
        });
        expect(JSON.stringify(at(document, '#/components/schemas'))).not.toContain('apiKey');
    });

    describe('operation ids', () => {
        test('become camelCase, keeping the original', async () => {
            const { document } = normaliseSpec(await fixture('openapi30.yaml'), '3.0', OPTIONS);
            const post = at(document, '#/paths/~1users/post');
            expect(post).toMatchObject({
                operationId: 'createUser',
                'x-original-operation-id': 'CreateUser',
            });
            expect(at(document, '#/paths/~1users/get')).toMatchObject({
                operationId: 'listUsers',
                'x-original-operation-id': 'list_users',
            });
            expect(at(document, '#/paths/~1users~1{id}/get')).toMatchObject({
                operationId: 'getUserById',
            });
        });

        test('are built from the route when missing', async () => {
            const { document } = normaliseSpec(await fixture('openapi30.yaml'), '3.0', OPTIONS);
            const operation = at(document, '#/paths/~1users~1{id}/delete');
            expect(operation).toMatchObject({ operationId: 'deleteUsersById' });
            expect(isRecord(operation) && 'x-original-operation-id' in operation).toBe(false);
        });

        test('are made unique, with a warning', () => {
            const { document, warnings } = normaliseSpec(
                openApi({
                    '/a': { get: { operationId: 'get_thing', responses: {} } },
                    '/b': { get: { operationId: 'getThing', responses: {} } },
                }),
                '3.0',
                OPTIONS,
            );
            expect(at(document, '#/paths/~1b/get/operationId')).toBe('getThing2');
            expect(warnings).toHaveLength(1);
        });

        test('toCamelCase handles separators, case and leading digits', () => {
            expect(toCamelCase('get-user by id')).toBe('getUserById');
            expect(toCamelCase('CreateUser')).toBe('createUser');
            expect(toCamelCase('2fa_enable')).toBe('op2faEnable');
        });
    });

    describe('requireBodies', () => {
        test('marks POST, PUT and PATCH bodies required unless stated', async () => {
            const { document } = normaliseSpec(await fixture('openapi30.yaml'), '3.0', OPTIONS);
            expect(at(document, '#/paths/~1users/post/requestBody/required')).toBe(true);
            expect(at(document, '#/paths/~1users~1{id}/patch/requestBody/required')).toBe(true);
        });

        test('keeps an explicit false, and skips GET', () => {
            const { document } = normaliseSpec(
                openApi({
                    '/a': {
                        post: { requestBody: { required: false, content: {} }, responses: {} },
                        get: { requestBody: { content: {} }, responses: {} },
                    },
                }),
                '3.0',
                OPTIONS,
            );
            expect(at(document, '#/paths/~1a/post/requestBody/required')).toBe(false);
            expect(at(document, '#/paths/~1a/get/requestBody/required')).toBeUndefined();
        });

        test('does nothing when switched off', async () => {
            const { document } = normaliseSpec(await fixture('openapi30.yaml'), '3.0', {
                ...OPTIONS,
                requireBodies: false,
            });
            expect(at(document, '#/paths/~1users/post/requestBody/required')).toBeUndefined();
        });

        test('marks the body parameter in Swagger 2.0', async () => {
            const version: TSpecVersion = '2.0';
            const { document } = normaliseSpec(await fixture('swagger2.json'), version, OPTIONS);
            expect(at(document, '#/paths/~1users/post/parameters/0/required')).toBe(true);
        });
    });

    describe('untrusted names', () => {
        test('a requestBody $ref to __proto__ does not pollute Object.prototype', () => {
            normaliseSpec(
                openApi({
                    '/a': { post: { requestBody: { $ref: '#/__proto__' }, responses: {} } },
                }),
                '3.0',
                OPTIONS,
            );
            expect(Object.hasOwn(Object.prototype, 'required')).toBe(false);
        });

        test('restores a hoisted security scheme whose schema is called constructor', () => {
            const document = openApi(
                {},
                { constructor: { type: 'apiKey', name: 'X-Key', in: 'header' } },
            );
            document['components'] = {
                schemas: { constructor: { type: 'apiKey', name: 'X-Key', in: 'header' } },
                securitySchemes: { Key: { $ref: '#/components/schemas/constructor' } },
            };
            const result = normaliseSpec(document, '3.0', OPTIONS).document;
            expect(at(result, '#/components/securitySchemes/Key')).toMatchObject({
                type: 'apiKey',
            });
        });

        test('does not treat an inherited name as a hoisted schema', () => {
            const document = openApi({});
            document['components'] = {
                schemas: {},
                securitySchemes: { Key: { $ref: '#/components/schemas/toString' } },
            };
            const result = normaliseSpec(document, '3.0', OPTIONS).document;
            expect(at(result, '#/components/securitySchemes/Key')).toEqual({
                $ref: '#/components/schemas/toString',
            });
        });
    });

    describe('requireResponseFields', () => {
        const schemas = {
            Out: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'number' } } },
            Shared: { type: 'object', properties: { c: { type: 'string' } } },
        };
        const paths = {
            '/out': {
                get: {
                    responses: {
                        '200': {
                            description: 'ok',
                            content: {
                                'application/json': {
                                    schema: {
                                        type: 'object',
                                        properties: { inline: { type: 'string' } },
                                    },
                                },
                            },
                        },
                        '201': {
                            description: 'ok',
                            content: {
                                'application/json': {
                                    schema: { $ref: '#/components/schemas/Out' },
                                },
                            },
                        },
                    },
                },
            },
            '/shared': {
                post: {
                    requestBody: {
                        content: {
                            'application/json': { schema: { $ref: '#/components/schemas/Shared' } },
                        },
                    },
                    responses: {
                        '200': {
                            description: 'ok',
                            content: {
                                'application/json': {
                                    schema: { $ref: '#/components/schemas/Shared' },
                                },
                            },
                        },
                    },
                },
            },
        };

        test('is off by default', () => {
            const { document } = normaliseSpec(openApi(paths, schemas), '3.0', OPTIONS);
            expect(at(document, '#/components/schemas/Out/required')).toBeUndefined();
        });

        test('requires response-only schemas, and warns about shared ones', () => {
            const { document, warnings } = normaliseSpec(openApi(paths, schemas), '3.0', {
                ...OPTIONS,
                requireResponseFields: true,
            });
            expect(at(document, '#/components/schemas/Out/required')).toEqual(['a', 'b']);
            expect(
                at(
                    document,
                    '#/paths/~1out/get/responses/200/content/application~1json/schema/required',
                ),
            ).toEqual(['inline']);
            expect(at(document, '#/components/schemas/Shared/required')).toBeUndefined();
            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toContain('Shared');
            expect(warnings[0]).not.toContain('Out');
        });
    });
});
