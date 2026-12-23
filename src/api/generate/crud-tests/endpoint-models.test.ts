import { describe, expect, test } from 'bun:test';
import { answers, inputOf } from './testing/index.ts';

describe('names', () => {
    const get = { responses: answers(200) };
    const namesOf = (...paths: readonly string[]) =>
        inputOf(Object.fromEntries(paths.map((path) => [path, { get }]))).models.map(
            ({ names }) => names,
        );

    test('stay apart when endpoints end in the same word', () => {
        const names = namesOf('/users/orders', '/shops/orders', '/orders');
        expect(new Set(names.map(({ create }) => create)).size).toBe(3);
        expect(names.map(({ folder }) => folder)).toEqual([
            'users-orders',
            'shops-orders',
            'orders',
        ]);
    });

    test('stay apart when only case or punctuation differs', () => {
        const names = namesOf('/order-items', '/orderItems', '/Order_Items');
        expect(new Set(names.map(({ folder }) => folder.toLowerCase())).size).toBe(3);
        expect(new Set(names.map(({ post }) => post.toLowerCase())).size).toBe(3);
    });

    test('are always valid code', () => {
        const [version, digits, word, reserved] = namesOf('/', '/2fa', '/status', '/classes');
        expect(version?.folder).toBe('root');
        expect(digits?.create).toMatch(/^create[A-Z]\w*$/u);
        expect(digits?.client).toBe('endpoint');
        expect(word?.client).toBe('endpoint');
        expect(reserved?.client).toBe('classes');
    });

    test('read well in a sentence', () => {
        const names = namesOf('/orders', '/users', '/umbrellas', '/order-items');
        expect(names.map(({ one }) => one)).toEqual([
            'an order',
            'a user',
            'an umbrella',
            'an order item',
        ]);
        expect(names.at(-1)?.many).toBe('order items');
    });
});
