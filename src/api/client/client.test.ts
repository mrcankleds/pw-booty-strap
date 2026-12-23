import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createServer, type Server } from 'node:http';
import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import * as z from 'zod';
import { ApiError } from './ApiError.ts';
import { ApiValidationError } from './ApiValidationError.ts';
import { createApiClient } from './client.ts';
import { createEndpointClient } from './endpoint/index.ts';
import type { IApiDefinition } from '../types/index.ts';

let server: Server;
let origin = '';
let context: APIRequestContext;

beforeAll(async () => {
    server = createServer((incoming, outgoing) => {
        if (incoming.url === '/gone') {
            outgoing.writeHead(204);
            outgoing.end();
        } else {
            outgoing.writeHead(404, { 'content-type': 'application/json' });
            outgoing.end('{"error":"nope"}');
        }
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

/** A stand-in for a generated SDK function: it calls the supplied fetch, like hey-api does. */
async function sdkCall(path: string, options: Record<string, unknown>): Promise<unknown> {
    const { fetch, baseUrl } = options as {
        fetch: (url: string) => Promise<Response>;
        baseUrl: string;
    };
    const response = await fetch(`${baseUrl}${path}`);
    const text = await response.text();
    if (!response.ok) {
        return {
            error: text === '' ? undefined : (JSON.parse(text) as unknown),
            request: new Request(`${baseUrl}${path}`),
            response,
        };
    }
    return {
        data: response.body === null ? null : text,
        request: new Request(`${baseUrl}${path}`),
        response,
    };
}

/** Builds a definition with a `remove` (bodyless 204) and a `missing` (404) operation. */
function definition(baseUrl: string): IApiDefinition {
    return {
        slug: 'demo',
        baseUrl,
        sdk: {
            remove: async (options: Record<string, unknown>) => sdkCall('/gone', options),
            missing: async (options: Record<string, unknown>) => sdkCall('/missing', options),
        },
        operations: {
            remove: { method: 'DELETE', path: '/gone', security: [], response: z.void() },
            missing: { method: 'GET', path: '/missing', security: [], response: z.string() },
        },
        auth: {},
    };
}

describe('createApiClient', () => {
    test('a bodyless 204 yields undefined data for a void schema', async () => {
        const client = createApiClient(definition(origin), context);
        const result = await client['remove']?.();
        expect(result?.data).toBeUndefined();
    });

    test('an error status rejects with an ApiError carrying the real status', async () => {
        const client = createApiClient(definition(origin), context);
        const failure = await client['missing']?.().then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(ApiError);
        expect(failure).toMatchObject({ status: 404 });
    });

    test('a failure without a response is a plain Error naming the operation', async () => {
        const client = createApiClient(definition('http://127.0.0.1:1'), context);
        const failure = await client['missing']?.().then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).not.toBeInstanceOf(ApiError);
        expect(failure).toBeInstanceOf(Error);
        expect(String(failure)).toContain('missing failed before a response');
        expect(failure).toHaveProperty('cause');
    });
});

/** What a rejected call rejected with, or `undefined` if it resolved. */
async function failureOf(call: unknown): Promise<unknown> {
    return Promise.resolve(call).then(
        () => undefined,
        (error: unknown) => error,
    );
}

/** A definition whose single operation `op` runs the given SDK function. */
function withSdk(
    sdk: (options: Record<string, unknown>) => Promise<unknown>,
    declared = true,
): IApiDefinition {
    return {
        slug: 'demo',
        baseUrl: 'http://127.0.0.1:1',
        sdk: { op: sdk },
        operations: declared
            ? { op: { method: 'GET', path: '/op', security: [], response: z.string() } }
            : {},
        auth: {},
    };
}

describe('createApiClient failure paths', () => {
    test('an SDK error without a response is a failure before a response', async () => {
        const client = createApiClient(
            withSdk(async () => Promise.resolve({ error: new Error('refused') })),
            context,
        );
        const failure = await failureOf(client['op']?.());
        expect(String(failure)).toContain('op failed before a response was received: refused');
    });

    test('a body that is not valid JSON is named, not quoted', async () => {
        const error = new SyntaxError('Unexpected token, "tok_SECRET" is not valid JSON');
        const response = new Response('tok_SECRET', { status: 200 });
        const sent = async ({ fetch }: Record<string, unknown>): Promise<void> => {
            // The adapter has been called once the SDK has a body to read.
            await (fetch as (url: string) => Promise<Response>)('http://127.0.0.1:1/op').catch(
                () => undefined,
            );
        };
        for (const sdk of [
            async (options: Record<string, unknown>) => {
                await sent(options);
                return { error, request: new Request('http://127.0.0.1:1/op'), response };
            },
            async (options: Record<string, unknown>) => {
                await sent(options);
                throw error;
            },
        ]) {
            const failure = await failureOf(createApiClient(withSdk(sdk), context)['op']?.());
            const shown = Bun.inspect(failure);
            expect(shown).toContain('is not valid JSON: GET /op');
            expect(shown).toContain('op ');
            expect(shown).not.toContain('SECRET');
        }
    });

    test('a TypeError from before the request was sent is not quoted', async () => {
        const client = createApiClient(
            withSdk(async () =>
                Promise.reject(new TypeError('"Bearer hidden" is an invalid value')),
            ),
            context,
        );
        const failure = await failureOf(client['op']?.());
        expect(String(failure)).toContain('could not be built');
        expect(String(failure)).not.toContain('hidden');
    });

    test('a thrown error after an abort rethrows the abort reason', async () => {
        const reason = new Error('cancelled');
        const client = createApiClient(
            withSdk(async () => Promise.reject(new Error('socket closed'))),
            context,
        );
        const call = client['op'];
        if (call === undefined) {
            throw new Error('No operation.');
        }
        // `signal` is a `RequestInit` option of the SDK, not part of the typed call options.
        const pending: unknown = Reflect.apply(call, undefined, [
            { signal: AbortSignal.abort(reason) },
        ]);
        const failure = await failureOf(pending);
        expect(failure).toBe(reason);
    });

    test('a 2xx response with an error reports the SDK error, or an invalid response', async () => {
        const ok = new Response('x', { status: 200 });
        const parseError = new Error('bad body');
        const first = createApiClient(
            withSdk(async () => Promise.resolve({ error: parseError, response: ok })),
            context,
        );
        expect(await failureOf(first['op']?.())).toBe(parseError);
        const second = createApiClient(
            withSdk(async () => Promise.resolve({ error: 'text', response: ok })),
            context,
        );
        expect(String(await failureOf(second['op']?.()))).toContain(
            'op returned an invalid response.',
        );
    });

    test('a result without data, request and response is rejected', async () => {
        const client = createApiClient(
            withSdk(async () => Promise.resolve({})),
            context,
        );
        expect(String(await failureOf(client['op']?.()))).toContain(
            'The SDK function "op" did not return a result.',
        );
    });

    test('an operation that the definition does not describe is rejected', async () => {
        const result = {
            data: 'x',
            request: new Request('http://127.0.0.1:1/op'),
            response: new Response('x'),
        };
        const client = createApiClient(
            withSdk(async () => Promise.resolve(result), false),
            context,
        );
        expect(String(await failureOf(client['op']?.()))).toContain(
            'The API "demo" has no operation "op".',
        );
    });
});

describe('createApiClient endpoints', () => {
    test('opens an endpoint once and calls the operation behind each method', async () => {
        const client = createApiClient(
            {
                ...definition(origin),
                endpoints: { '/gone': { methods: { delete: { collection: 'remove' } } } } as const,
            },
            context,
        );
        const gone = client.endpoint('/gone');
        expect(Object.keys(gone)).toEqual(['delete']);
        expect(client.endpoint('/gone')).toBe(gone);
        expect(await gone.delete()).toBeUndefined();
    });

    test('a page binds its endpoint alone, with the filter mode it asks for', async () => {
        const item = z.array(z.object({ name: z.string() }));
        const things = {
            ...withSdk(async () =>
                Promise.resolve({
                    data: [{ name: 'a' }, { name: 'b' }],
                    request: new Request('http://127.0.0.1:1/op'),
                    response: new Response('x'),
                }),
            ),
            operations: { op: { method: 'GET', path: '/op', security: [], response: item } },
            endpoints: {
                '/op': { methods: { get: { collection: 'op' } }, list: { query: [] } },
            },
            filter: 'query',
        } as const;
        const byDefault = createEndpointClient(things, context, '/op', {});
        const local = createEndpointClient(things, context, '/op', { filter: 'local' });
        expect(await byDefault['filterBy']?.({ name: 'a' })).toHaveLength(2);
        expect(await local['filterBy']?.({ name: 'a' })).toEqual([{ name: 'a' }]);
    });

    test('an endpoint that names an unknown operation or filter mode is rejected', () => {
        const broken = {
            ...definition(origin),
            endpoints: { '/x': { methods: { get: { collection: 'nothing' } } } },
        } as const;
        expect(() => createEndpointClient(broken, context, '/x', {})).toThrow(
            'The API "demo" has no operation "nothing".',
        );
        expect(() =>
            createEndpointClient(broken, context, '/x', { filter: 'remote' as never }),
        ).toThrow('The filter mode "remote" is unknown.');
        const undescribed = {
            ...withSdk(async () => Promise.resolve({}), false),
            endpoints: { '/op': { methods: { get: { collection: 'op' } } } },
        } as const;
        expect(() => createEndpointClient(undescribed, context, '/op', {})).toThrow(
            'The API "demo" has no operation "op".',
        );
    });

    test('a definition from an older generator asks for a new run', () => {
        const client = createApiClient(definition(origin), context);
        expect(() => client.endpoint('/gone' as never)).toThrow(
            'The API "demo" describes no endpoints. Run `pw-booty-strap generate-api` again',
        );
    });
});

/** A definition whose `op` answers with the given status and body, validated as a user. */
function answering(
    status: number,
    body: unknown,
    overrides: Partial<IApiDefinition> = {},
): IApiDefinition {
    const request = new Request('http://127.0.0.1:1/users/url-secret');
    const response = new Response('x', { status });
    return {
        ...withSdk(async () =>
            Promise.resolve(
                status < 300 ? { data: body, request, response } : { error: body, response },
            ),
        ),
        operations: {
            op: {
                method: 'GET',
                path: '/users/{id}',
                security: [],
                response: z.strictObject({ id: z.number(), tags: z.array(z.string()) }),
            },
        },
        ...overrides,
    };
}

describe('ApiError', () => {
    test('names the operation, method and path template, and leaves the body out', async () => {
        const client = createApiClient(answering(404, { token: 'body-secret' }), context);
        const failure = await failureOf(client['op']?.());
        expect(failure).toBeInstanceOf(ApiError);
        expect(failure).toMatchObject({
            message: 'op failed with 404: GET /users/{id}',
            operationId: 'op',
            method: 'GET',
            path: '/users/{id}',
            status: 404,
            body: { token: 'body-secret' },
        });
    });

    test('appends the body when the client or the API asks for it', async () => {
        const body = { error: 'nope' };
        const plain = 'op failed with 404: GET /users/{id}';
        const expected = `${plain}\nResponse body: {"error":"nope"}`;
        const byClient = createApiClient(answering(404, body), context, { includeErrorBody: true });
        const byApi = createApiClient(answering(404, body, { includeErrorBody: true }), context);
        const off = createApiClient(answering(404, body, { includeErrorBody: true }), context, {
            includeErrorBody: false,
        });
        expect(await failureOf(byClient['op']?.())).toHaveProperty('message', expected);
        expect(await failureOf(byApi['op']?.())).toHaveProperty('message', expected);
        expect(await failureOf(off['op']?.())).toHaveProperty('message', plain);
    });

    test('shortens a long body', async () => {
        const client = createApiClient(answering(500, 'x'.repeat(5000)), context, {
            includeErrorBody: true,
        });
        const failure = await failureOf(client['op']?.());
        const message = failure instanceof Error ? failure.message : '';
        expect(message.length).toBeLessThan(1100);
        expect(message).toEndWith('…');
    });
});

describe('ApiValidationError', () => {
    test('describes a response that does not match, without its values', async () => {
        const client = createApiClient(
            answering(200, { id: 'body-secret', tags: [], 'key-secret': 1 }),
            context,
            { includeErrorBody: true },
        );
        const failure = await failureOf(client['op']?.());
        if (!(failure instanceof ApiValidationError)) {
            throw new Error('Expected an ApiValidationError.');
        }
        expect(failure).toMatchObject({
            name: 'ApiValidationError',
            operationId: 'op',
            method: 'GET',
            path: '/users/{id}',
            status: 200,
        });
        expect(failure.message).toContain('GET /users/{id}');
        expect(failure.message).toContain('200');
        expect(failure.message).toContain('id: Invalid input: expected number, received string');
        expect(failure.message).not.toContain('secret');
        // Zod's own message quotes unknown keys, and reporters print the cause.
        expect(failure.cause).toBeUndefined();
        expect(Bun.inspect(failure.issues)).toContain('key-secret');
    });

    test('lists at most ten issues', async () => {
        const tags = Array.from({ length: 14 }, (_, index) => index);
        const client = createApiClient(answering(200, { id: 1, tags }), context);
        const failure = await failureOf(client['op']?.());
        const message = failure instanceof Error ? failure.message : '';
        expect(message).toContain('tags.9: ');
        expect(message).not.toContain('tags.10: ');
        expect(message).toContain('and 4 more');
    });

    test('says that a request which fails validation was not sent', async () => {
        const invalid = z.object({ body: z.object({ name: z.string() }) });
        const { error } = invalid.safeParse({ body: { name: 7_654_321 } });
        const reported = async (): Promise<unknown> => Promise.resolve({ error });
        const thrown = async (): Promise<unknown> => Promise.reject(error ?? new Error('none'));
        for (const sdk of [reported, thrown]) {
            const failure = await failureOf(createApiClient(withSdk(sdk), context)['op']?.());
            expect(failure).toBeInstanceOf(ApiValidationError);
            expect(failure).toMatchObject({ status: undefined, method: 'GET', path: '/op' });
            const message = failure instanceof Error ? failure.message : '';
            expect(message).toContain('was not sent');
            expect(message).toContain('body.name: ');
            expect(message).not.toContain('7654321');
        }
    });
});

describe('createApiClient credentials', () => {
    test('uses the security of the called operation, not of one with a like path', async () => {
        const seen: string[] = [];
        const echoing = createServer((incoming, outgoing) => {
            seen.push(String(incoming.headers['x-key'] ?? 'none'));
            outgoing.end('ok');
        });
        await new Promise<void>((resolve) => {
            echoing.listen(0, '127.0.0.1', resolve);
        });
        const address = echoing.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No TCP port.');
        }
        const call = async (options: Record<string, unknown>): Promise<unknown> =>
            sdkCall('/users/me', options);
        const client = createApiClient(
            {
                slug: 'demo',
                baseUrl: `http://127.0.0.1:${String(address.port)}`,
                sdk: { me: call, byId: call },
                operations: {
                    me: { method: 'GET', path: '/users/me', security: [], response: z.string() },
                    byId: {
                        method: 'GET',
                        path: '/users/{id}',
                        security: [['Key']],
                        response: z.string(),
                    },
                },
                auth: { Key: () => 'sent' },
                securitySchemes: { Key: { type: 'apiKey', in: 'header', name: 'x-key' } },
            },
            context,
        );
        try {
            await client.byId();
            await client.me();
            expect(seen).toEqual(['sent', 'none']);
        } finally {
            echoing.close();
        }
    });
});

describe('createApiClient path parameters', () => {
    const seen: string[] = [];
    let asked = 0;
    let listening: Server;
    let root = '';

    beforeAll(async () => {
        listening = createServer((incoming, outgoing) => {
            seen.push(incoming.url ?? '');
            outgoing.end('ok');
        });
        await new Promise<void>((resolve) => {
            listening.listen(0, '127.0.0.1', resolve);
        });
        const address = listening.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No TCP port.');
        }
        root = `http://127.0.0.1:${String(address.port)}`;
    });

    afterAll(() => {
        listening.close();
    });

    /** Calls a secured operation whose URL is built the way the generated SDK builds it. */
    async function call(
        template: string,
        value: string,
        prefix = '/service-a',
        encode: (text: string) => string = encodeURIComponent,
    ): Promise<unknown> {
        seen.length = 0;
        asked = 0;
        const client = createApiClient(
            {
                slug: 'demo',
                baseUrl: `${root}${prefix}`,
                sdk: {
                    op: async (options: Record<string, unknown>) => {
                        const { fetch, baseUrl } = options as {
                            fetch: (url: string) => Promise<Response>;
                            baseUrl: string;
                        };
                        const url = `${baseUrl}${template.replace('{id}', encode(value))}`;
                        try {
                            const response = await fetch(url);
                            return { data: 'ok', request: new Request(url), response };
                        } catch (error: unknown) {
                            return { error };
                        }
                    },
                },
                operations: {
                    op: {
                        method: 'GET',
                        path: template,
                        security: [['Key']],
                        response: z.string(),
                    },
                },
                auth: {
                    Key: () => {
                        asked += 1;
                        return 'sent';
                    },
                },
                securitySchemes: { Key: { type: 'apiKey', in: 'header', name: 'x-key' } },
            },
            context,
        );
        return failureOf(client.op());
    }

    test.each(['.', '..', ''])('refuses %p before a credential or a request', async (value) => {
        for (const template of ['/users/{id}/posts', '/users/{id}']) {
            for (const prefix of ['', '/service-a', '/service-a/']) {
                const failure = await call(template, value, prefix);
                const message = failure instanceof Error ? failure.message : '';
                expect(message).toContain('op was not sent');
                expect(message).toContain(`a path parameter changed the path of GET ${template}`);
                expect({ asked, seen: seen.length }).toEqual({ asked: 0, seen: 0 });
            }
        }
    });

    test('refuses an encoded dot segment in a hand-built URL, without quoting it', async () => {
        const failure = await call('/users/{id}/posts', '%2e%2e', '', (text) => text);
        expect(String(failure)).toContain('a path parameter changed the path');
        expect(String(failure)).not.toContain('%2e');
        expect(seen).toHaveLength(0);
    });

    test.each(['../admin', '%2e%2e', 'a/b', 'a?b', 'a#b', 'a b', 'v1.2', '..a', 'é', '...'])(
        'sends %p as one segment',
        async (value) => {
            for (const prefix of ['', '/service-a', '/service-a/']) {
                expect(await call('/users/{id}/posts', value, prefix)).toBeUndefined();
                expect(seen).toHaveLength(1);
                expect(asked).toBe(1);
            }
        },
    );

    test.each(['/', '/users/{id}/', '/my files/{id}', '/café/{id}.{id}', '/users#all'])(
        'accepts the template %p',
        async (template) => {
            expect(await call(template, '7', '/my service/')).toBeUndefined();
            expect(seen).toHaveLength(1);
        },
    );
});
