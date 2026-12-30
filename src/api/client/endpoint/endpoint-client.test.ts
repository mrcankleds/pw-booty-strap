import { describe, expect, test } from 'bun:test';
import * as z from 'zod';
import type {
    IEndpoint,
    IOperationMeta,
    IStreamEvent,
    TFilterMode,
    THttpMethod,
} from '../../types/index.ts';
import { rejectionOf } from '../../../lib/testing/rejection-of.ts';
import type { TBoundCall, TBoundRawCall, TBoundStream } from '../bind-operation.ts';
import { buildEndpointClient } from './endpoint-client.ts';

/** One call that reached an operation: its id and the options it was given. */
type TSeen = readonly [string, object | undefined];

/** The message that a call rejects with; fails when the client has no such method. */
async function failureOf(call: Promise<unknown> | undefined): Promise<string> {
    if (call === undefined) {
        throw new Error('The client has no such method.');
    }
    return rejectionOf(call);
}

/** Describes an operation that accepts anything. */
function meta(method: THttpMethod, path: string, hasBody = false): IOperationMeta {
    return { method, path, security: [], response: z.unknown(), ...(hasBody ? { hasBody } : {}) };
}

/** Gives one event. */
async function* eventsOf(data: unknown): AsyncGenerator<IStreamEvent> {
    yield await Promise.resolve({ data });
}

/** Builds a client, by default of `path`, whose operations record calls and answer with `data`. */
function build(
    path: string,
    endpoint: IEndpoint,
    operations: Readonly<Record<string, IOperationMeta>>,
    data?: unknown,
    mode: TFilterMode = 'auto',
    opened = path,
): { client: ReturnType<typeof buildEndpointClient>; seen: TSeen[]; bound: string[] } {
    const seen: TSeen[] = [];
    const bound: string[] = [];
    const bind = (id: string): TBoundCall => {
        bound.push(id);
        return async (options) => {
            seen.push([id, options]);
            return Promise.resolve({
                data,
                request: new Request('http://x.test'),
                response: new Response(null, { headers: { allow: 'GET' } }),
            });
        };
    };
    const raw = (id: string): TBoundRawCall => {
        return async (options) => {
            seen.push([`raw ${id}`, options]);
            return Promise.resolve({ status: 418, headers: new Headers(), body: data });
        };
    };
    const stream = (id: string): TBoundStream => {
        return async (options) => {
            seen.push([`stream ${id}`, options]);
            return Promise.resolve({
                events: eventsOf(data),
                close: async () => Promise.resolve(),
            });
        };
    };
    const client = buildEndpointClient(
        { slug: 'demo', operations, endpoints: { [path]: endpoint } },
        Object.assign(bind, { raw, stream }),
        opened,
        mode,
    );
    return { client, seen, bound };
}

const BOTH = { collection: 'all', item: 'one' } as const;

describe('the arguments of an endpoint method', () => {
    test('are placed by identifier, body and options', async () => {
        const { client, seen } = build(
            '/users',
            { methods: { get: BOTH, post: { collection: 'add', item: 'act' } } },
            {
                all: meta('GET', '/users'),
                one: meta('GET', '/users/{id}'),
                add: meta('POST', '/users', true),
                act: meta('POST', '/users/{id}', true),
            },
        );
        await client['get']?.();
        await client['get']?.({ query: { page: 2 } });
        await client['get']?.('a', { query: { full: true } });
        await client['get']?.(0);
        await client['post']?.({ name: 'Ada' });
        await client['post']?.(1, { name: 'Ada' }, { headers: { a: 'b' } });
        await client['post']?.();
        expect(seen).toEqual([
            ['all', {}],
            ['all', { query: { page: 2 } }],
            ['one', { query: { full: true }, path: { id: 'a' } }],
            ['one', { path: { id: 0 } }],
            ['add', { body: { name: 'Ada' } }],
            ['act', { headers: { a: 'b' }, path: { id: 1 }, body: { name: 'Ada' } }],
            ['add', {}],
        ]);
    });

    test('name every identifier when the path has several', async () => {
        const orders = build(
            '/users/{id}/orders',
            { methods: { get: BOTH } },
            { all: meta('GET', '/users/{id}/orders'), one: meta('GET', '/users/{id}/orders/{no}') },
        );
        await orders.client['get']?.('a');
        await orders.client['get']?.({ id: 'a', no: 1 });
        const lines = build(
            '/users/{id}/orders/{no}/lines',
            { methods: { get: BOTH } },
            {
                all: meta('GET', '/users/{id}/orders/{no}/lines'),
                one: meta('GET', '/users/{id}/orders/{no}/lines/{line}'),
            },
        );
        await lines.client['get']?.({ id: 'a', no: 1 });
        await lines.client['get']?.({ id: 'a', no: 1, line: 2 });
        expect([...orders.seen, ...lines.seen]).toEqual([
            ['all', { path: { id: 'a' } }],
            ['one', { path: { id: 'a', no: 1 } }],
            ['all', { path: { id: 'a', no: 1 } }],
            ['one', { path: { id: 'a', no: 1, line: 2 } }],
        ]);
    });

    test('never fall back to the collection when an identifier is undefined', async () => {
        const { client, seen } = build(
            '/users',
            { methods: { delete: { collection: 'clear', item: 'remove' } } },
            { clear: meta('DELETE', '/users', true), remove: meta('DELETE', '/users/{id}') },
        );
        expect(await failureOf(client['delete']?.(undefined))).toContain(
            'DELETE /users/{id} needs a value for "id", but got undefined',
        );
        expect(seen).toEqual([]);
        await client['delete']?.();
        expect(seen).toEqual([['clear', {}]]);
    });

    test('may be a list, for a path parameter that takes one', async () => {
        const { client, seen } = build(
            '/users',
            { methods: { get: BOTH } },
            { all: meta('GET', '/users'), one: meta('GET', '/users/{ids}') },
        );
        await client['get']?.([1, 2]);
        expect(seen).toEqual([['one', { path: { ids: [1, 2] } }]]);
        for (const unusable of [[], [1, '..'], [undefined], [[1]]]) {
            expect(await failureOf(client['get']?.(unusable))).toContain('needs a value for "ids"');
        }
    });

    test('are checked before anything is sent', async () => {
        const { client, seen } = build(
            '/users',
            { methods: { get: BOTH, delete: { item: 'remove' } } },
            {
                all: meta('GET', '/users'),
                one: meta('GET', '/users/{id}'),
                remove: meta('DELETE', '/users/{id}'),
            },
        );
        for (const unusable of ['', '.', '..', Number.NaN, undefined, null, { id: 1 }]) {
            expect(await failureOf(client['delete']?.(unusable))).toContain(
                'DELETE /users/{id} needs a value for "id"',
            );
        }
        // An id that is missing by mistake must not list everything.
        expect(await failureOf(client['get']?.(undefined))).toContain('got undefined');
        expect(await failureOf(client['delete']?.('a', 'b'))).toContain(
            'takes its options as an object',
        );
        expect(seen).toEqual([]);
    });
});

describe('buildEndpointClient', () => {
    test('binds only its own operations, and answers head and options with headers', async () => {
        const { client, bound } = build(
            '/users',
            { methods: { head: { collection: 'check' }, options: { collection: 'allowed' } } },
            {
                check: meta('HEAD', '/users'),
                allowed: meta('OPTIONS', '/users'),
                other: meta('GET', '/other'),
            },
        );
        expect(bound).toEqual(['check', 'allowed']);
        for (const method of ['head', 'options']) {
            const headers = await client[method]?.();
            expect(headers instanceof Headers && headers.get('allow')).toBe('GET');
        }
    });

    test('explains an endpoint that the API does not have', () => {
        const endpoints = Object.fromEntries(
            Array.from({ length: 12 }, (_, index) => [`/e${String(index)}`, { methods: {} }]),
        );
        const nothing = (): never => {
            throw new Error('Nothing to bind.');
        };
        const open = (path: string) => (): unknown =>
            buildEndpointClient(
                { slug: 'demo', operations: {}, endpoints },
                Object.assign(nothing, { raw: nothing, stream: nothing }),
                path,
                'auto',
            );
        expect(open('/nope')).toThrow('"/e9" and 2 more. If it is new');
        expect(open('/e1/{id}')).toThrow('Use "/e1" and pass the identifier');
        expect(open('toString')).toThrow('has no endpoint "toString"');
    });
});

describe('withResponse and raw', () => {
    const operations = {
        all: meta('GET', '/users'),
        one: meta('GET', '/users/{id}'),
        act: meta('POST', '/users/{id}', true),
        check: meta('HEAD', '/users/{id}'),
    };
    const endpoint = {
        methods: { get: BOTH, post: { item: 'act' }, head: { item: 'check' } },
        list: { query: [] },
    } as const;

    test('withResponse takes the arguments of the plain call', async () => {
        const { client, seen } = build('/users', endpoint, operations);
        await client['get']?.withResponse?.({ query: { page: 2 } });
        await client['get']?.withResponse?.(1);
        expect(seen).toEqual([
            ['all', { query: { page: 2 } }],
            ['one', { path: { id: 1 } }],
        ]);
    });

    test('raw takes them too, with any values', async () => {
        const { client, seen } = build('/users', endpoint, operations);
        await client['get']?.raw?.({ anonymous: true });
        await client['get']?.raw?.('NaN', { query: { page: 'x' } });
        await client['post']?.raw?.(1, 'junk', { anonymous: true });
        expect(seen).toEqual([
            ['raw all', { anonymous: true }],
            ['raw one', { query: { page: 'x' }, path: { id: 'NaN' } }],
            ['raw act', { anonymous: true, path: { id: 1 }, body: 'junk' }],
        ]);
    });

    test('resolve with the plain result and the response, or with what was received', async () => {
        const { client } = build('/users', endpoint, operations, { id: 1 });
        const { get, head } = client;
        const read = await get?.withResponse?.(1);
        expect(read).toMatchObject({ data: { id: 1 }, response: { status: 200 } });
        expect(Object.keys(read ?? {})).toEqual(['data', 'response']);
        const checked = await head?.withResponse?.(1);
        expect(checked).toHaveProperty('data', new Headers({ allow: 'GET' }));
        expect(await get?.raw?.(1)).toMatchObject({ status: 418, body: { id: 1 } });
    });

    test('refuse an identifier that names nothing', async () => {
        const { client, seen } = build('/users', endpoint, operations);
        for (const unusable of ['', '..', undefined]) {
            expect(await failureOf(client['get']?.raw?.(unusable))).toContain('needs a value');
            expect(await failureOf(client['get']?.withResponse?.(unusable))).toContain('"id"');
        }
        expect(seen).toEqual([]);
    });

    test('the path of an item opens only the methods of an item', async () => {
        const { client, seen, bound } = build(
            '/users',
            endpoint,
            operations,
            undefined,
            'auto',
            '/users/{id}',
        );
        expect(Object.keys(client)).toEqual(['get', 'post', 'head']);
        expect(bound).toEqual(['one', 'act', 'check']);
        await client['get']?.(1);
        expect(await failureOf(client['get']?.())).toContain('needs a value for "id"');
        expect(seen).toEqual([['one', { path: { id: 1 } }]]);
    });
});

describe('stream', () => {
    test('takes the arguments of the plain call, and sends when somebody reads', async () => {
        const item = { type: 'text/event-stream', item: z.unknown() };
        const { client, seen } = build(
            '/users',
            { methods: { get: BOTH, post: { collection: 'add' } } },
            {
                all: { ...meta('GET', '/users'), stream: item },
                one: meta('GET', '/users/{id}'),
                add: meta('POST', '/users', true),
            },
            'hello',
        );
        const stream = client['get']?.stream?.({ query: { page: 2 } });
        expect(seen).toEqual([]);
        expect(await stream?.take(1)).toEqual([{ data: 'hello' }]);
        expect(seen).toEqual([['stream all', { query: { page: 2 } }]]);
        expect(client['post']).not.toHaveProperty('stream');
    });
});

const ITEMS = [
    { id: 1, name: 'Ada', address: { city: 'London', zip: null } },
    { id: 2, name: 'Grace', address: { city: 'New York', zip: '1' } },
    { id: 3, name: 'Adam' },
];

describe('filterBy', () => {
    /** Builds a filterable `/users` that answers with `data`. */
    const users = (
        mode: TFilterMode,
        data: unknown = ITEMS,
        key?: string,
    ): ReturnType<typeof build> =>
        build(
            '/users',
            {
                methods: { get: { collection: 'all' } },
                list: { query: ['name'], ...(key === undefined ? {} : { key }) },
            },
            { all: meta('GET', '/users') },
            data,
            mode,
        );

    test.each([
        ['auto', { query: { name: 'Ada' } }, 1],
        ['query', { query: { name: 'Ada', id: 1 } }, 3],
        ['local', {}, 1],
    ] as const)('%s sends and checks what it should', async (mode, sent, count) => {
        const { client, seen } = users(mode);
        expect(await client['filterBy']?.({ name: 'Ada', id: 1 })).toHaveLength(count);
        expect(seen).toEqual([['all', sent]]);
    });

    test('matches nested fields and null exactly', async () => {
        const { client } = users('local');
        expect(await client['filterBy']?.({ address: { city: 'London' } })).toEqual([ITEMS[0]]);
        expect(await client['filterBy']?.({ address: { zip: null } })).toEqual([ITEMS[0]]);
        expect(await client['filterBy']?.({})).toEqual(ITEMS);
    });

    test('reads a wrapped list, and none when it is absent', async () => {
        const wrapped = users('auto', { items: ITEMS }, 'items');
        expect(await wrapped.client['filterBy']?.({ id: 2 })).toEqual([ITEMS[1]]);
        expect(await users('auto', {}, 'items').client['filterBy']?.({ id: 2 })).toEqual([]);
    });

    test('lets an explicit query win', async () => {
        const { client, seen } = users('auto');
        await client['filterBy']?.({ name: 'Ada' }, { query: { name: 'A', page: 2 } });
        expect(seen).toEqual([['all', { query: { name: 'A', page: 2 } }]]);
    });

    test('rejects criteria that would match by accident', async () => {
        const { client, seen } = users('auto');
        expect(await failureOf(client['filterBy']?.({ name: undefined }))).toContain(
            'filterBy got undefined for "name"',
        );
        expect(await failureOf(client['filterBy']?.({ address: { city: undefined } }))).toContain(
            '"address.city"',
        );
        expect(await failureOf(client['filterBy']?.())).toContain('needs an object');
        expect(seen).toEqual([]);
    });
});
