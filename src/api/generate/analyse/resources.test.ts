import { describe, expect, test } from 'bun:test';
import type { THttpMethod } from '../../types/index.ts';
import type { IOperationInfo } from './operations/index.ts';
import { groupResources, inferRoute, resourceNameOf } from './resources.ts';

/** Builds an operation with the given route. */
function op(method: THttpMethod, path: string, id: string): IOperationInfo {
    return { id, method, path, security: [], hasBody: method !== 'GET' };
}

describe('resourceNameOf', () => {
    test('singularises and capitalises', () => {
        expect(resourceNameOf('users')).toBe('User');
        expect(resourceNameOf('categories')).toBe('Category');
        expect(resourceNameOf('order-items')).toBe('OrderItem');
        expect(resourceNameOf('status')).toBe('Status');
    });
});

describe('inferRoute', () => {
    test('classifies collection and item routes', () => {
        expect(inferRoute('POST', '/users')).toEqual({ resource: 'User', operation: 'create' });
        expect(inferRoute('GET', '/users')).toEqual({ resource: 'User', operation: 'list' });
        expect(inferRoute('GET', '/users/{id}')).toEqual({ resource: 'User', operation: 'read' });
        expect(inferRoute('PATCH', '/users/{id}')).toEqual({
            resource: 'User',
            operation: 'update',
        });
        expect(inferRoute('PUT', '/users/{id}')).toEqual({
            resource: 'User',
            operation: 'replace',
        });
        expect(inferRoute('DELETE', '/users/{id}')).toEqual({
            resource: 'User',
            operation: 'delete',
        });
    });

    test('reads and changes an endpoint that holds one thing like an item', () => {
        const operations = (['GET', 'PUT', 'PATCH', 'DELETE', 'POST'] as const).map(
            (method) => inferRoute(method, '/settings', true)?.operation,
        );
        expect(operations).toEqual(['read', 'replace', 'update', 'delete', 'create']);
    });

    test('skips api and version prefixes and handles sub-collections', () => {
        expect(inferRoute('GET', '/api/v2/users/{id}/orders')).toEqual({
            resource: 'Order',
            operation: 'list',
        });
    });

    test('has no guess for methods without CRUD meaning', () => {
        expect(inferRoute('HEAD', '/users')).toBeUndefined();
        expect(inferRoute('DELETE', '/users')).toBeUndefined();
        expect(inferRoute('GET', '/')).toBeUndefined();
    });
});

describe('groupResources', () => {
    const operations = [
        op('GET', '/users', 'listUsers'),
        op('POST', '/users', 'createUser'),
        op('GET', '/users/{id}', 'getUser'),
        op('POST', '/users/{id}/activate', 'activateUser'),
        op('GET', '/orders', 'listOrders'),
    ];

    test('groups by resource, sorted by name', () => {
        const { groups } = groupResources(operations, {}, new Set());
        expect(groups.map((group) => group.name)).toEqual(['Activate', 'Order', 'User']);
        expect(groups.find((group) => group.name === 'User')?.operations.create?.id).toBe(
            'createUser',
        );
    });

    test('overrides correct the guess', () => {
        const { groups, warnings } = groupResources(
            operations,
            {
                'POST /users/{id}/activate': { resource: 'User', operation: 'update' },
            },
            new Set(),
        );
        expect(groups.map((group) => group.name)).toEqual(['Order', 'User']);
        expect(groups.find((group) => group.name === 'User')?.operations.update?.id).toBe(
            'activateUser',
        );
        expect(warnings).toEqual([]);
    });

    test('warns about overrides that match nothing and about clashes', () => {
        const { warnings } = groupResources(
            [op('GET', '/users/{id}', 'a'), op('GET', '/users/{userId}', 'b')],
            { 'GET /nowhere': { resource: 'X', operation: 'list' } },
            new Set(),
        );
        expect(warnings.some((warning) => warning.includes('matches no operation'))).toBe(true);
        expect(warnings.some((warning) => warning.includes('keeping GET /users/{id}'))).toBe(true);
    });
});
