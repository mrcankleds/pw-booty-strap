import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { loadSpec } from '../../spec/load.ts';
import { normaliseSpec } from '../normalise/index.ts';
import {
    baseUrlCredentialWarning,
    baseUrlOf,
    forEachOperation,
    listOperations,
} from './operations.ts';

const FIXTURES = fileURLToPath(new URL('../../../../../tests/api/fixtures/', import.meta.url));
const OPTIONS = { requireBodies: true, requireResponseFields: false } as const;

describe('listOperations', () => {
    test('lists operations with bodies and security, for every spec family', async () => {
        const cases = [
            ['swagger2.json', '2.0'],
            ['openapi30.yaml', '3.0'],
            ['v31/openapi.yaml', '3.1'],
        ] as const;
        for (const [file, version] of cases) {
            const { document } = await loadSpec('x', file, { cwd: FIXTURES, offline: true });
            const operations = listOperations(
                normaliseSpec(document, version, OPTIONS).document,
                version,
            );
            const byId = new Map(operations.map((operation) => [operation.id, operation]));
            expect(byId.get('createUser')).toMatchObject({
                method: 'POST',
                path: '/users',
                hasBody: true,
                security: [['ApiKeyAuth']],
            });
            expect(byId.get('listUsers')).toMatchObject({ hasBody: false, security: [] });
            expect(byId.get('deleteUsersById')?.security).toEqual([['BearerAuth']]);
        }
    });
});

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
        forEachOperation(document, (path, _method, _item, operation) => {
            ids.push(`${path}:${String(operation['operationId'])}`);
        });
        expect(ids).toEqual(['/users:listUsers', '/people:listUsers']);
    });

    test('normalising gives each path its own copy with a unique id', () => {
        const { document: normalised } = normaliseSpec(document, '3.1', OPTIONS);
        const operations = listOperations(normalised, '3.1');
        expect(operations.map((operation) => [operation.path, operation.id])).toEqual([
            ['/users', 'listUsers'],
            ['/people', 'listUsers2'],
        ]);
    });
});

describe('baseUrlOf', () => {
    test('reads the first server of OpenAPI 3.x, filling in variables', () => {
        const servers = [
            { url: 'https://{env}.example.com/v1/', variables: { env: { default: 'api' } } },
        ];
        expect(baseUrlOf({ servers }, '3.0')).toBe('https://api.example.com/v1');
    });

    test('builds the URL from host, scheme and base path in Swagger 2.0', () => {
        expect(baseUrlOf({ host: 'x.test', schemes: ['https'], basePath: '/api' }, '2.0')).toBe(
            'https://x.test/api',
        );
        expect(baseUrlOf({ host: 'x.test' }, '2.0')).toBe('http://x.test');
    });

    test('gives up on relative or missing servers', () => {
        expect(baseUrlOf({ servers: [{ url: '/v1' }] }, '3.1')).toBeUndefined();
        expect(baseUrlOf({}, '3.0')).toBeUndefined();
        expect(baseUrlOf({}, '2.0')).toBeUndefined();
    });
});

describe('baseUrlOf userinfo', () => {
    test('drops credentials embedded in a server URL', () => {
        expect(
            baseUrlOf({ servers: [{ url: 'https://user:pw@api.example.com/v1/' }] }, '3.0'),
        ).toBe('https://api.example.com/v1');
        expect(baseUrlOf({ servers: [{ url: 'https://tok@api.example.com' }] }, '3.0')).toBe(
            'https://api.example.com',
        );
    });

    test('drops credentials embedded in a Swagger host', () => {
        expect(baseUrlOf({ host: 'user:pw@api.example.com', basePath: '/v1' }, '2.0')).toBe(
            'http://api.example.com/v1',
        );
    });

    test('keeps an @ that is not userinfo', () => {
        expect(baseUrlOf({ servers: [{ url: 'https://api.example.com/@v1' }] }, '3.0')).toBe(
            'https://api.example.com/@v1',
        );
    });
});

describe('baseUrlCredentialWarning', () => {
    test('names the origin when the API has security schemes', () => {
        const warning = baseUrlCredentialWarning('https://api.example.com/v1', true);
        expect(warning).toContain('https://api.example.com');
        expect(warning).toContain('baseUrl');
    });

    test('stays quiet without security schemes or without a spec URL', () => {
        expect(baseUrlCredentialWarning('https://api.example.com/v1', false)).toBeUndefined();
        expect(baseUrlCredentialWarning(undefined, true)).toBeUndefined();
    });
});
