import { describe, expect, test } from 'bun:test';
import * as z from 'zod';
import type { THttpMethod } from '../../types/index.ts';
import { createdBy, matchCall, type IMatchedCall } from './creations.ts';

/** An operation, of which only the method and path matter here. */
function operation(method: THttpMethod, path: string): object {
    return { method, path, security: [], response: z.unknown() };
}

const API = {
    slug: 'shop',
    baseUrl: 'https://shop.example.com/api',
    operations: {
        addUser: operation('POST', '/users'),
        putUser: operation('PUT', '/users/{userId}'),
        removeUser: operation('DELETE', '/users/{userId}'),
        addOrder: operation('POST', '/users/{userId}/orders'),
        removeOrder: operation('DELETE', '/users/{userId}/orders/{order-id}'),
        addMember: operation('POST', '/groups/{groupId}/members'),
        removeMember: operation('DELETE', '/groups/{groupId}/members/{userId}'),
        addLine: operation('POST', '/order-lines'),
        removeLine: operation('DELETE', '/order-lines/{id}'),
        sendMail: operation('POST', '/mails'),
    },
    endpoints: {
        '/users': {
            methods: {
                post: { collection: 'addUser' },
                put: { item: 'putUser' },
                delete: { item: 'removeUser' },
            },
        },
        '/users/{userId}/orders': {
            methods: { post: { collection: 'addOrder' }, delete: { item: 'removeOrder' } },
        },
        '/groups/{groupId}/members': {
            methods: { post: { collection: 'addMember' }, delete: { item: 'removeMember' } },
        },
        '/order-lines': {
            methods: { post: { collection: 'addLine' }, delete: { item: 'removeLine' } },
        },
        '/mails': { methods: { post: { collection: 'sendMail' } } },
    },
} as unknown as Parameters<typeof matchCall>[0];

/** Matches a request to a path below the base URL. */
function match(method: string, path: string): IMatchedCall | undefined {
    return matchCall(API, method, new URL(`https://shop.example.com/api${path}`));
}

/** What an answer to a `POST` says was created. */
function createdAt(path: string, body: unknown, status = 201, location?: string): unknown {
    const call = match('POST', path);
    return call && createdBy(call, { status, location, body: JSON.stringify(body) });
}

/** What an answer to `POST /users` says was created. */
function created(body: unknown, status = 201, location?: string): unknown {
    return createdAt('/users', body, status, location);
}

describe('matchCall', () => {
    test('finds the endpoint, what is known and what is missing', () => {
        expect(match('POST', '/users/7/orders?dry=1')).toEqual({
            place: { api: 'shop', baseUrl: API.baseUrl, endpoint: '/users/{userId}/orders' },
            removal: { id: 'removeOrder', path: '/users/{userId}/orders/{order-id}' },
            known: { userId: '7' },
            missing: 'order-id',
        });
        expect(match('PUT', '/users/a%20b')).toMatchObject({
            known: { userId: 'a b' },
            missing: undefined,
        });
    });

    test.each([
        ['a method that creates nothing', 'GET', '/users'],
        ['an item without DELETE', 'POST', '/mails'],
        ['a path that is not in the schema', 'POST', '/users/7/other'],
    ])('ignores %s', (_name, method, path) => {
        expect(match(method, path)).toBeUndefined();
    });

    test('ignores another origin and another base path', () => {
        expect(
            matchCall(API, 'POST', new URL('https://other.example.com/api/users')),
        ).toBeUndefined();
        expect(matchCall(API, 'POST', new URL('https://shop.example.com/users'))).toBeUndefined();
    });
});

describe('createdBy', () => {
    test.each([
        ['the name of the parameter', { userId: 4, id: 9 }, '4'],
        ['another naming style', { user_id: 'u4' }, 'u4'],
        ['a plain id', { id: 4 }, '4'],
        ['a plain id with an underscore', { _id: 'x' }, 'x'],
        ['a wrapper', { data: { id: 4 } }, '4'],
        ['a wrapper with a message', { success: true, request_id: 'r1', data: { id: 4 } }, '4'],
    ])('reads %s', (_name, body, userId) => {
        expect(created(body)).toEqual([{ userId }]);
    });

    test('reads every item of a list', () => {
        expect(created([{ id: 1 }, { id: 2 }])).toEqual([{ userId: '1' }, { userId: '2' }]);
    });

    test('takes a list for a creation only when the answer is 201', () => {
        // A search is often a POST that answers 200 with records that exist already.
        expect(created([{ id: 1 }, { id: 2 }], 200)).toEqual([]);
        expect(created({ data: [{ id: 1 }] }, 200)).toEqual([]);
        expect(created({ id: 1 }, 200)).toEqual([{ userId: '1' }]);
    });

    test('does not take the id of the parent for that of the item', () => {
        const call = match('POST', '/users/7/orders');
        const answer = (body: object): unknown =>
            call && createdBy(call, { status: 201, body: JSON.stringify(body) });
        expect(answer({ id: 7, name: 'Ada' })).toBeUndefined();
        expect(answer({ id: 8 })).toEqual([{ userId: '7', 'order-id': '8' }]);
        expect(answer({ orderId: 7 })).toEqual([{ userId: '7', 'order-id': '7' }]);
    });

    test('prefers a Location that is the path of an item, also on a redirect', () => {
        expect(created({ id: 9 }, 201, '/api/users/4')).toEqual([{ userId: '4' }]);
        expect(created(undefined, 303, 'https://shop.example.com/api/users/4')).toEqual([
            { userId: '4' },
        ]);
        expect(created({ id: 9 }, 201, '/confirmation/4')).toEqual([{ userId: '9' }]);
        expect(created({ id: 9 }, 201, 'https://other.example.com/api/users/4')).toEqual([
            { userId: '9' },
        ]);
    });

    test('never takes the id of something else', () => {
        // Deleting user 5 because the new user belongs to company 5 would be a disaster.
        expect(created({ company: { id: 5 } })).toBeUndefined();
        expect(created({ companyId: 5, name: 'Ada' })).toBeUndefined();
        expect(created([{ id: 1 }, { name: 'no id' }])).toBeUndefined();
    });

    test('takes the identifier of the item itself, not of what it refers to', () => {
        // An order line has the product in `item`, and a webhook has what it sends in `data`.
        const line = { id: 100, quantity: 2, item: { id: 5 } };
        expect(createdAt('/order-lines', line)).toEqual([{ id: '100' }]);
        expect(createdAt('/order-lines', { id: 101, data: { id: 5 } })).toEqual([{ id: '101' }]);
        expect(createdAt('/order-lines', { quantity: 2, item: { id: 5 } })).toBeUndefined();
    });

    test('takes a plain id only for what the path is about', () => {
        // The 55 is the membership, and user 55 is somebody else.
        const members = '/groups/1/members';
        expect(createdAt(members, { id: 55, user: { id: 7 } })).toBeUndefined();
        expect(createdAt(members, { id: 55, role: 'reader' })).toBeUndefined();
        expect(createdAt(members, { id: 55, userId: 7 })).toEqual([{ groupId: '1', userId: '7' }]);
        expect(created({ id: 55, user: { id: 7 } })).toBeUndefined();
    });

    test('does not take the id of a job for that of the item', () => {
        expect(created({ id: 3, status: 'queued' }, 202, '/api/jobs/3')).toBeUndefined();
        expect(created({ id: 3, userId: 4 }, 202)).toEqual([{ userId: '4' }]);
        expect(created({ id: 3 }, 202, '/api/users/4')).toEqual([{ userId: '4' }]);
    });

    test('takes no list below a parent, which can hold what was there before', () => {
        expect(createdAt('/users/7/orders', [{ id: 1 }, { id: 2 }])).toBeUndefined();
        expect(createdAt('/users/7/orders', [{ orderId: 1 }], 200)).toEqual([]);
    });

    test.each([[undefined], [{}], [[]], ['text'], [{ id: '' }], [{ id: null }]])(
        'does not know what %p created',
        (body) => {
            expect(created(body)).toBeUndefined();
        },
    );

    test('never takes a number that JavaScript has rounded', () => {
        const largest = Number.MAX_SAFE_INTEGER;
        expect(created({ id: largest })).toEqual([{ userId: String(largest) }]);
        // The server sent ...993, and parsing makes that ...992, which may be another record.
        const call = match('POST', '/users');
        const answer = { status: 201, body: '{ "id": 9007199254740993 }' };
        expect(call && createdBy(call, answer)).toBeUndefined();
        const location = '/api/users/9007199254740993';
        expect(call && createdBy(call, { ...answer, location })).toEqual([
            { userId: '9007199254740993' },
        ]);
    });

    test('never takes another field when the identifier is a rounded number', () => {
        const call = match('POST', '/users/7/orders');
        const createdWith = (body: string): unknown =>
            call && createdBy(call, { status: 201, body });
        expect(createdWith('{ "orderId": 9007199254740993, "id": 5 }')).toBeUndefined();
        expect(createdWith('{ "orderId": 6, "id": 5 }')).toEqual([
            { userId: '7', 'order-id': '6' },
        ]);
    });

    test('creates nothing with an error or an unrelated redirect', () => {
        expect(created({ id: 4 }, 422)).toEqual([]);
        expect(created({ id: 4 }, 409, '/api/users/4')).toEqual([]);
        expect(created(undefined, 302, '/login')).toEqual([]);
    });

    test('takes a PUT for a creation only when it answers 201', () => {
        const call = match('PUT', '/users/4');
        expect(call && createdBy(call, { status: 201 })).toEqual([{ userId: '4' }]);
        expect(call && createdBy(call, { status: 200 })).toEqual([]);
    });
});
