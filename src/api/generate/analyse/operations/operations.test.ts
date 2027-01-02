import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { loadSpec } from '../../spec/load.ts';
import { normaliseSpec } from '../normalise/index.ts';
import { baseUrlCredentialWarning, listOperations } from './operations.ts';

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
            const operations = listOperations(normaliseSpec(document, version, OPTIONS).spec);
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

    test('normalising gives each path its own copy with a unique id', () => {
        const { spec } = normaliseSpec(document, '3.1', OPTIONS);
        const operations = listOperations(spec);
        expect(operations.map((operation) => [operation.path, operation.id])).toEqual([
            ['/users', 'listUsers'],
            ['/people', 'listUsers2'],
        ]);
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
