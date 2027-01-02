import { describe, expect, test } from 'bun:test';
import { SpecDocument } from './SpecDocument.ts';

describe('path items that are references', () => {
    const document = {
        paths: {
            '/users': { $ref: '#/components/pathItems/Users' },
            '/people': { $ref: '#/paths/~1users' },
            '/loop': { $ref: '#/paths/~1loop' },
        },
        components: {
            pathItems: {
                Users: { get: { operationId: 'listUsers', responses: {} } },
            },
        },
    };

    test('are followed by chain, and a loop yields no operations', () => {
        const ids: string[] = [];
        new SpecDocument(document, '3.1').forEachOperation((path, _method, _item, operation) => {
            ids.push(`${path}:${String(operation['operationId'])}`);
        });
        expect(ids).toEqual(['/users:listUsers', '/people:listUsers']);
    });
});

describe('the parts with a name', () => {
    const named = { Name: { type: 'string' } };
    const key = { Key: { type: 'oauth2' } };

    test.each([
        ['2.0', { definitions: named, securityDefinitions: key }],
        ['3.0', { components: { schemas: named, securitySchemes: key } }],
        ['3.1', { components: { schemas: named, securitySchemes: key } }],
    ] as const)('are found where version %s keeps them', (version, document) => {
        const spec = new SpecDocument(document, version);
        expect(spec.namedSchemas()).toBe(named);
        expect(spec.securityDefinitions()).toBe(key);
    });

    test('are not looked for where another version keeps them', () => {
        const swagger = new SpecDocument({ components: { schemas: named } }, '2.0');
        expect(swagger.namedSchemas()).toBeUndefined();
        const openApi = new SpecDocument({ definitions: named }, '3.0');
        expect(openApi.namedSchemas()).toBeUndefined();
    });
});

describe('the base URL', () => {
    test('reads the first server of OpenAPI 3.x, filling in variables', () => {
        const servers = [
            { url: 'https://{env}.example.com/v1/', variables: { env: { default: 'api' } } },
        ];
        expect(new SpecDocument({ servers }, '3.0').baseUrl()).toBe('https://api.example.com/v1');
    });

    test('builds the URL from host, scheme and base path in Swagger 2.0', () => {
        expect(
            new SpecDocument(
                { host: 'x.test', schemes: ['https'], basePath: '/api' },
                '2.0',
            ).baseUrl(),
        ).toBe('https://x.test/api');
        expect(new SpecDocument({ host: 'x.test' }, '2.0').baseUrl()).toBe('http://x.test');
    });

    test('gives up on relative or missing servers', () => {
        expect(new SpecDocument({ servers: [{ url: '/v1' }] }, '3.1').baseUrl()).toBeUndefined();
        expect(new SpecDocument({}, '3.0').baseUrl()).toBeUndefined();
        expect(new SpecDocument({}, '2.0').baseUrl()).toBeUndefined();
    });
});

describe('the base URL with credentials', () => {
    test('drops credentials embedded in a server URL', () => {
        expect(
            new SpecDocument(
                { servers: [{ url: 'https://user:pw@api.example.com/v1/' }] },
                '3.0',
            ).baseUrl(),
        ).toBe('https://api.example.com/v1');
        expect(
            new SpecDocument(
                { servers: [{ url: 'https://tok@api.example.com' }] },
                '3.0',
            ).baseUrl(),
        ).toBe('https://api.example.com');
    });

    test('drops credentials embedded in a Swagger host', () => {
        expect(
            new SpecDocument({ host: 'user:pw@api.example.com', basePath: '/v1' }, '2.0').baseUrl(),
        ).toBe('http://api.example.com/v1');
    });

    test('keeps an @ that is not userinfo', () => {
        expect(
            new SpecDocument(
                { servers: [{ url: 'https://api.example.com/@v1' }] },
                '3.0',
            ).baseUrl(),
        ).toBe('https://api.example.com/@v1');
    });
});
