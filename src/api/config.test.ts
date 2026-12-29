import { describe, expect, test } from 'bun:test';
import type { IApiSettings } from '../define-config.ts';
import { DEFAULT_API_OUTPUT } from '../lib/settings/index.ts';
import { parseApiSettings } from './config.ts';

describe('parseApiSettings', () => {
    test('fills in every default', () => {
        const config = parseApiSettings({ api: { users: {} } });
        expect(config).toEqual({
            output: DEFAULT_API_OUTPUT,
            filter: 'auto',
            includeErrorBody: false,
            cleanUp: false,
            generateTests: false,
            allowPermanent: false,
            api: {
                users: { requireBodies: true, requireResponseFields: false, resources: {} },
            },
        });
    });

    test('keeps every supported field', () => {
        const input: IApiSettings = {
            apiOptions: {
                output: 'tests/generated api',
                identities: 'tests/people.ts',
                filter: 'local',
                includeErrorBody: true,
            },
            api: {
                users: {
                    schema: 'https://api.example.com/openapi.json',
                    baseUrl: 'http://localhost:3000',
                    requireBodies: false,
                    requireResponseFields: true,
                    filter: 'query',
                    includeErrorBody: false,
                    cleanUp: false,
                    resources: {
                        'POST /users/{id}/activate': { resource: 'User', operation: 'update' },
                    },
                },
                billingV2: { schema: ['docs/a.yaml', 'docs/b.yaml'] },
                orders: {
                    schema: {
                        url: 'https://api.example.com/private.json',
                        identity: 'admin',
                        header: 'X-API-Key',
                    },
                },
            },
        };
        const config = parseApiSettings(input);
        expect(config.output).toBe('tests/generated api');
        expect(config.identities).toBe('tests/people.ts');
        expect(config.filter).toBe('local');
        expect(config.includeErrorBody).toBe(true);
        expect(config.api['users']?.includeErrorBody).toBe(false);
        expect(config.api['users']?.filter).toBe('query');
        expect(config.api['billingV2']?.filter).toBeUndefined();
        expect(config.api['users']?.resources).toEqual(input.api?.['users']?.resources ?? {});
        expect(config.api['billingV2']?.schema).toEqual(['docs/a.yaml', 'docs/b.yaml']);
        expect(config.api['orders']?.schema).toEqual({
            url: 'https://api.example.com/private.json',
            identity: 'admin',
            header: 'X-API-Key',
        });
    });

    test('lets tests leave data behind for every API, or all but one', () => {
        const config = parseApiSettings({
            apiOptions: { allowPermanent: true },
            api: { users: {}, billing: { allowPermanent: false } },
        });
        expect(config.allowPermanent).toBe(true);
        expect(config.api['users']?.allowPermanent).toBeUndefined();
        expect(config.api['billing']?.allowPermanent).toBe(false);
    });

    test('keeps the statuses that count as a refusal, for every API and for one', () => {
        const refusals = { brokenValues: [400, 409], noSignIn: [401], unknownId: [404, 410] };
        const config = parseApiSettings({
            apiOptions: { refusals },
            api: { users: {}, billing: { refusals: { brokenValues: [409] } } },
        });
        expect(config.refusals).toEqual(refusals);
        expect(config.api['users']?.refusals).toBeUndefined();
        expect(config.api['billing']?.refusals).toEqual({ brokenValues: [409] });
    });

    test('writes tests only for the APIs that do not opt out', () => {
        const config = parseApiSettings({
            apiOptions: { cleanUp: true, generateTests: true },
            api: { users: {}, billing: { cleanUp: false, generateTests: false } },
        });
        expect(config.generateTests).toBe(true);
        expect(config.api['users']?.generateTests).toBeUndefined();
        expect(config.api['billing']?.generateTests).toBe(false);
    });

    test('keeps the kinds of tests to leave out, for every API and for one', () => {
        const config = parseApiSettings({
            apiOptions: { cleanUp: true, generateTests: { limits: false } },
            api: { users: {}, billing: { generateTests: { brokenValues: false, limits: true } } },
        });
        expect(config.generateTests).toEqual({ limits: false });
        expect(config.api['billing']?.generateTests).toEqual({ brokenValues: false, limits: true });
    });

    test.each([
        [
            'generated tests without clean-up',
            { apiOptions: { generateTests: true }, api: { users: {} } },
            /Set `cleanUp: true` as well/u,
        ],
        [
            'generated tests for an API without clean-up',
            {
                apiOptions: { cleanUp: true, generateTests: true },
                api: { users: { cleanUp: false } },
            },
            /Set `generateTests: false` for this API as well/u,
        ],
        [
            'an unknown kind of test',
            { apiOptions: { cleanUp: true, generateTests: { limit: false } }, api: { users: {} } },
            /Unrecognized key: "limit"/u,
        ],
        [
            'kinds of tests without clean-up',
            { apiOptions: { generateTests: { limits: false } }, api: { users: {} } },
            /Set `cleanUp: true` as well/u,
        ],
        [
            'kinds of tests for an API while no tests are written',
            { api: { users: { generateTests: { limits: false } } } },
            /Set `generateTests: true` in `apiOptions` as well/u,
        ],
        [
            'tests turned on for one API',
            { apiOptions: { cleanUp: true }, api: { users: { generateTests: true } } },
            /Use false, or an object .*brokenValues, filters, limits, noSignIn, permissions, unknownId/u,
        ],
        ['an empty api object', { api: {} }, /at least one API/u],
        ['a kebab-case slug', { api: { 'my-api': {} } }, /camelCase slug/u],
        ['a slug starting with a digit', { api: { '2users': {} } }, /camelCase slug/u],
        ['an unknown top-level key', { api: { users: {} }, extra: 1 }, /extra/u],
        ['an unknown shared option', { api: { users: {} }, apiOptions: { ouput: 'x' } }, /ouput/u],
        ['an unknown API key', { api: { users: { schemas: 'x' } } }, /schemas/u],
        [
            'an unknown filter mode',
            { apiOptions: { filter: 'remote' }, api: { users: {} } },
            /filter/u,
        ],
        [
            'a non-boolean includeErrorBody',
            { apiOptions: { includeErrorBody: 'yes' }, api: { users: {} } },
            /includeErrorBody/u,
        ],
        [
            'a refusal that is a success',
            { apiOptions: { refusals: { brokenValues: [200] } }, api: { users: {} } },
            /brokenValues/u,
        ],
        [
            'a refusal that is not in a list',
            { api: { users: { refusals: { noSignIn: 401 } } } },
            /list of statuses, such as \[400, 409\]/u,
        ],
        [
            'an empty list of refusals',
            { api: { users: { refusals: { unknownId: [] } } } },
            /at least one status/u,
        ],
        [
            'an unknown kind of refusal',
            { api: { users: { refusals: { broken: [409] } } } },
            /broken/u,
        ],
        ['an empty schema list', { api: { users: { schema: [] } } }, /schema/u],
        ['an empty schema path', { api: { users: { schema: '' } } }, /schema/u],
        [
            'a schema identity without a URL',
            { api: { users: { schema: { identity: 'admin' } } } },
            /\{ url, identity \}/u,
        ],
        [
            'a schema identity for a file',
            { api: { users: { schema: { url: 'docs/a.yaml', identity: 'admin' } } } },
            /schema/u,
        ],
        [
            'a header name with a line break',
            {
                api: {
                    users: {
                        schema: {
                            url: 'https://x.test/a.json',
                            identity: 'admin',
                            header: 'X-Key\r\nHost',
                        },
                    },
                },
            },
            /schema/u,
        ],
        ['a non-HTTP base URL', { api: { users: { baseUrl: 'ftp://x.test' } } }, /baseUrl/u],
        [
            'an absolute identities path',
            { apiOptions: { identities: '/x.ts' }, api: { users: {} } },
            /relative path/u,
        ],
        [
            'identities above the project',
            { apiOptions: { identities: '../x.ts' }, api: { users: {} } },
            /relative/u,
        ],
        [
            'an absolute output',
            { apiOptions: { output: '/tmp/api' }, api: { users: {} } },
            /relative path/u,
        ],
        [
            'an output above the project',
            { apiOptions: { output: '../api' }, api: { users: {} } },
            /relative/u,
        ],
        [
            'a resources key without a method',
            {
                api: {
                    users: { resources: { '/users': { resource: 'User', operation: 'list' } } },
                },
            },
            /METHOD \/path/u,
        ],
        [
            'a lower-case method',
            {
                api: {
                    users: { resources: { 'get /users': { resource: 'User', operation: 'list' } } },
                },
            },
            /METHOD \/path/u,
        ],
        [
            'a camelCase resource name',
            {
                api: {
                    users: { resources: { 'GET /users': { resource: 'user', operation: 'list' } } },
                },
            },
            /PascalCase/u,
        ],
        [
            'an unknown operation',
            {
                api: {
                    users: {
                        resources: { 'GET /users': { resource: 'User', operation: 'search' } },
                    },
                },
            },
            /operation/u,
        ],
        [
            'the partial operation',
            {
                api: {
                    users: {
                        resources: { 'GET /users': { resource: 'User', operation: 'partial' } },
                    },
                },
            },
            /operation/u,
        ],
    ])('rejects %s', (_name, config, message) => {
        expect(() => parseApiSettings(config)).toThrow(message);
    });

    test('names the config file and keeps the zod error as the cause', () => {
        let caught: unknown;
        try {
            parseApiSettings({ api: {} }, 'config/playwright.config.ts');
        } catch (error) {
            caught = error;
        }
        expect(caught).toBeInstanceOf(Error);
        expect(caught instanceof Error ? caught.message : '').toContain(
            'Invalid API settings in config/playwright.config.ts',
        );
        expect(caught instanceof Error ? caught.cause : undefined).toBeDefined();
    });
});
