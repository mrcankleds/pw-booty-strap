import { describe, expect, test } from 'bun:test';
import * as z from 'zod';
import type { IApiDefinition } from '../types/index.ts';
import { mockedOperation, operationRoute } from './mock.ts';

describe('operationRoute', () => {
    const route = operationRoute('http://localhost:3000/v1/', '/users/{id}');

    test('matches the operation whatever its parameter or query string', () => {
        expect(route.test('http://localhost:3000/v1/users/42')).toBe(true);
        expect(route.test('http://localhost:3000/v1/users/42?expand=1')).toBe(true);
    });

    test.each(['/a b/{id}', '/café/{id}', '/users/{id}/'])(
        'matches %s as a browser sends it',
        (path) => {
            const { href } = new URL(`http://localhost:3000/v1${path.replace('{id}', '42')}`);
            expect(operationRoute('http://localhost:3000/v1/', path).test(href)).toBe(true);
        },
    );

    test('does not match another path or origin', () => {
        expect(route.test('http://localhost:3000/v1/orders/42')).toBe(false);
        expect(route.test('http://example.com/v1/users/42')).toBe(false);
    });
});

describe('mockedOperation', () => {
    const definition: IApiDefinition = {
        slug: 'demo',
        baseUrl: 'http://127.0.0.1',
        sdk: {},
        operations: {
            getThing: {
                method: 'GET',
                path: '/things/{id}',
                security: [],
                response: z.object({
                    id: z.number(),
                    name: z.string(),
                    note: z.string().optional(),
                }),
            },
        },
        auth: {},
    };

    test('serves a body that matches the response schema as it is', async () => {
        const given = { id: 1, name: 'Ada' };
        const { operation, body } = await mockedOperation(definition, 'getThing', given);
        expect(operation.path).toBe('/things/{id}');
        expect(body).toBe(given);
    });

    test('makes what is left out', async () => {
        const { body } = await mockedOperation(definition, 'getThing', { name: 'Ada' });
        expect(body).toEqual({ id: 1, name: 'Ada' });
    });

    test('rejects a body with a wrong value, and names only that', async () => {
        const failure = mockedOperation(definition, 'getThing', { id: 'x' });
        await expect(failure).rejects.toThrow(/does not match its response schema/u);
        await expect(failure).rejects.not.toThrow(/name/u);
    });

    test('rejects an unknown operation', async () => {
        const failure = mockedOperation(definition, 'nope', {});
        await expect(failure).rejects.toThrow(/no operation/u);
    });
});
