import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createServer, type Server } from 'node:http';
import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import * as z from 'zod';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import type { ICredentialContext, IRawResponse } from '../types/index.ts';
import { createBinder, type IApiClientOptions, type TBoundRawCall } from './bind-operation.ts';

/** What the server answers, by path below `/users/`: a status, a content type and a body. */
const ANSWERS: Readonly<Record<string, readonly [number, string | undefined, string | Buffer]>> = {
    json: [422, 'application/problem+json', '{"error":"name"}'],
    broken: [500, 'application/json', '<oops>'],
    text: [503, 'text/plain; charset=utf-8', '123'],
    untyped: [400, undefined, '{"a":1}'],
    binary: [200, 'application/octet-stream', Buffer.from([0xff, 0xfe, 0x00])],
    empty: [404, 'application/json', ''],
    none: [204, undefined, ''],
    denied: [401, 'application/json', '{"error":"token"}'],
};

/** The path and the API key of every request, oldest first. */
const SEEN: (readonly [string, string | undefined])[] = [];

/** What the credential supplier was asked for, oldest first. */
const ASKED: ICredentialContext[] = [];

let server: Server;
let origin = '';
let context: APIRequestContext;

beforeAll(async () => {
    server = createServer((incoming, outgoing) => {
        const url = incoming.url ?? '';
        const key = incoming.headers['x-key'];
        SEEN.push([url, typeof key === 'string' ? key : undefined]);
        const [status, type, body] = ANSWERS[url.replace('/users/', '')] ?? [200, undefined, 'ok'];
        outgoing.writeHead(status, type === undefined ? {} : { 'content-type': type });
        outgoing.end(body);
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('No TCP port.');
    }
    origin = `http://127.0.0.1:${String(address.port)}`;
    context = await playwrightRequest.newContext();
});

afterAll(async () => {
    await context.dispose();
    server.close();
});

beforeEach(() => {
    SEEN.length = 0;
    ASKED.length = 0;
});

/** What a stand-in for a generated SDK function is called with. */
interface ISdkOptions {
    readonly path: { readonly id: string };
    readonly baseUrl: string;
    readonly signal?: AbortSignal;
    readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
    readonly requestValidator?: unknown;
}

/** Calls the API as hey-api does: its own options first, and errors as results. */
async function sdkFunction(options: ISdkOptions): Promise<unknown> {
    const { path, baseUrl, signal, fetch } = options;
    // hey-api runs its own validator unless the caller's options replace it, even by `undefined`.
    if (!('requestValidator' in options) || options.requestValidator !== undefined) {
        return { error: new Error('The input was validated.') };
    }
    try {
        const url = `${baseUrl}/users/${encodeURIComponent(path.id)}`;
        return { data: {}, response: await fetch(url, signal === undefined ? {} : { signal }) };
    } catch (error: unknown) {
        return { error };
    }
}

/** Binds the raw call of a secured `GET /users/{id}`, whose supplier returns a new key each time. */
function bindRaw(options: IApiClientOptions = {}, baseUrl = origin): TBoundRawCall {
    return createBinder(
        {
            slug: 'demo',
            baseUrl,
            sdk: { read: sdkFunction },
            operations: {
                read: {
                    method: 'GET',
                    path: '/users/{id}',
                    security: [['Key']],
                    response: z.never(),
                },
            },
            auth: {
                Key: (asked: ICredentialContext) => {
                    ASKED.push(asked);
                    return `key-${String(ASKED.length)}`;
                },
            },
            securitySchemes: { Key: { type: 'apiKey', in: 'header', name: 'x-key' } },
        },
        context,
        options,
    ).raw('read');
}

/** Reads `/users/{id}` without checks. */
async function read(id: string, options: object = {}): Promise<IRawResponse> {
    return bindRaw()({ path: { id }, ...options });
}

describe('a raw call', () => {
    test.each([
        ['json', 422, { error: 'name' }],
        ['broken', 500, '<oops>'],
        ['text', 503, '123'],
        ['untyped', 400, { a: 1 }],
        ['empty', 404, undefined],
        ['none', 204, undefined],
    ])('resolves with the status and body of %p', async (id, status, body) => {
        const answer = await read(id);
        expect(answer.status).toBe(status);
        expect(answer.body).toEqual(body);
        expect(answer.headers).toBeInstanceOf(Headers);
    });

    test('keeps a body that is not text', async () => {
        const { body } = await read('binary');
        if (!(body instanceof Blob)) {
            throw new Error('Expected a Blob.');
        }
        expect([...new Uint8Array(await body.arrayBuffer())]).toEqual([0xff, 0xfe, 0x00]);
    });

    test('shows a 401 after one attempt, without renewing the credentials', async () => {
        const { status } = await bindRaw({ retryOnUnauthorized: true })({ path: { id: 'denied' } });
        expect(status).toBe(401);
        expect(SEEN).toEqual([['/users/denied', 'key-1']]);
        expect(ASKED.map(({ forceRefresh }) => forceRefresh)).toEqual([false]);
    });

    test('asks for no credential when it is anonymous', async () => {
        expect((await read('json', { anonymous: true })).status).toBe(422);
        expect(SEEN).toEqual([['/users/json', undefined]]);
        expect(ASKED).toEqual([]);
    });

    test.each([{}, { anonymous: true }])('stays on its own path with %p', async (options) => {
        expect(await rejectionOf(read('..', options))).toContain(
            'a path parameter changed the path of GET /users/{id}',
        );
        expect(SEEN).toEqual([]);
        expect(ASKED).toEqual([]);
    });

    test('cannot be pointed elsewhere by its options', async () => {
        const elsewhere = { baseUrl: 'http://127.0.0.1:1', fetch: globalThis.fetch };
        expect((await read('json', elsewhere)).status).toBe(422);
        expect(SEEN).toHaveLength(1);
    });

    test.each([{}, { anonymous: true }])('rejects with the abort reason, %p', async (options) => {
        const reason = new Error('cancelled');
        const failure = await read('json', { ...options, signal: AbortSignal.abort(reason) }).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBe(reason);
        expect(SEEN).toEqual([]);
    });

    test('explains a failure without a response, and quotes no value', async () => {
        const call = bindRaw({}, 'http://127.0.0.1:1');
        const message = await rejectionOf(call({ path: { id: 'private' } }));
        expect(message).toContain('read failed before a response was received');
        expect(message).toContain('ECONNREFUSED');
        expect(message).not.toMatch(/private|key-1/u);
    });
});
