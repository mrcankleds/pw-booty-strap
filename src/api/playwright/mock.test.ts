import { describe, expect, test } from 'bun:test';
import { operationRoute } from './mock.ts';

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
