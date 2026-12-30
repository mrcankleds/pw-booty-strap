import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import * as z from 'zod';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import type { IApiDefinition, IStreamMeta } from '../types/index.ts';
import type { IAnswer } from './fetch/index.ts';
import { createBinder } from './bind-operation.ts';
import { createApiClient } from './client.ts';

type TRoute = (outgoing: ServerResponse, incoming: IncomingMessage) => void;

/** Starts to answer with a stream, and leaves it open. */
const events =
    (text: string, type = 'text/event-stream; charset=utf-8'): TRoute =>
    (outgoing) => {
        outgoing.writeHead(200, { 'content-type': type });
        outgoing.write(text);
    };

/** How the server answers `/feed`. */
let route: TRoute;
/** The requests that arrived, and how many connections the client closed. */
let seen: IncomingMessage[] = [];
let closed: Promise<void>;
let server: Server;
let origin = '';
let context: APIRequestContext;

beforeAll(async () => {
    server = createServer((incoming, outgoing) => {
        seen.push(incoming);
        closed = new Promise((resolve) => {
            outgoing.on('close', resolve);
        });
        if (incoming.url === '/cookie') {
            outgoing.setHeader('set-cookie', [
                'here=1',
                'elsewhere=1; Path=/other',
                'safe=1; Secure',
            ]);
            outgoing.end();
        } else if (incoming.url === '/moved') {
            outgoing.writeHead(307, { location: '/feed' }).end();
        } else {
            route(outgoing, incoming);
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
    await context.get(`${origin}/cookie`);
});

afterAll(async () => {
    await context.dispose();
    server.closeAllConnections();
    server.close();
});

beforeEach(() => {
    seen = [];
});

/** What a test changes about the API. */
interface IChanges {
    readonly stream?: Partial<IStreamMeta>;
    readonly path?: string;
    readonly baseUrl?: string;
    readonly tokens?: string[];
}

/** The types that the generator would write for it. */
interface IOperations {
    readonly feed: {
        readonly request: { readonly url: string };
        readonly response: unknown;
        readonly security: 'Bearer';
        readonly stream: { readonly item: { readonly price: number }; readonly isOnly: true };
    };
}

/** An API with a feed of prices that needs a token. */
function definition({
    stream,
    path = '/feed',
    baseUrl = origin,
    tokens,
}: IChanges = {}): IApiDefinition<string, IOperations> {
    return {
        slug: 'demo',
        baseUrl,
        sdk: {
            feed: async ({ fetch, signal }: Record<string, unknown>) => {
                const url = `${baseUrl}${path}`;
                const send = fetch as (url: string, init: RequestInit) => Promise<Response>;
                const response = await send(url, signal instanceof AbortSignal ? { signal } : {});
                return { data: undefined, request: new Request(url), response };
            },
        },
        operations: {
            feed: {
                method: 'GET',
                path,
                security: [['Bearer']],
                response: z.unknown(),
                stream: {
                    type: 'text/event-stream',
                    isOnly: true,
                    item: z.object({ price: z.number() }),
                    ...stream,
                },
            },
        },
        securitySchemes: { Bearer: { type: 'http', scheme: 'bearer' } },
        auth: { Bearer: () => tokens?.shift() ?? 'token' },
    };
}

/** Opens the feed. */
function feed(changes?: IChanges, options?: object) {
    const client = createApiClient(definition(changes), context);
    return client.feed.stream(options);
}

describe('a stream', () => {
    test('gives each item while the answer is still going on, then closes it', async () => {
        route = events('data: {"price":1}\n\nevent: change\nid: 2\ndata: {"price":2}\n\n');
        expect(await feed().take(2)).toEqual([
            { data: { price: 1 } },
            { data: { price: 2 }, event: 'change', id: '2' },
        ]);
        await closed;
        const [request] = seen;
        expect(request?.headers).toMatchObject({
            accept: 'text/event-stream',
            authorization: 'Bearer token',
            cookie: 'here=1',
        });
    });

    test('checks each item against the schema', async () => {
        route = events('data: {"price":"high"}\n\n');
        expect(await rejectionOf(feed().take(1))).toContain('price: Invalid input');
        route = events('data: soon\n\n');
        expect(await rejectionOf(feed().take(1))).toContain('expected object, received string');
        await closed;
    });

    test('ends at [DONE], unless its items are text', async () => {
        route = events('data: {"price":1}\n\ndata: [DONE]\n\n');
        expect(await feed().take(5)).toHaveLength(1);
        const stream = { isText: true, item: z.string() };
        const [, last] = await feed({ stream }).take(2);
        expect(last).toHaveProperty('data', '[DONE]');
    });

    test('reads JSON Lines, whatever the server calls them', async () => {
        route = events('{"price":1}\n{"price":2}\n', 'application/x-ndjson');
        const items = await feed({ stream: { type: 'application/jsonl' } }).take(2);
        expect(items).toEqual([{ data: { price: 1 } }, { data: { price: 2 } }]);
    });

    test('has no items when the answer has no body', async () => {
        route = (outgoing) => outgoing.writeHead(204).end();
        expect(await feed().take(1)).toEqual([]);
    });

    test('follows a redirect', async () => {
        route = events('data: {"price":1}\n\n');
        expect(await feed({ path: '/moved' }).take(1)).toHaveLength(1);
        expect(seen.map(({ url }) => url)).toEqual(['/moved', '/feed']);
    });

    test('renews the credentials once after a 401', async () => {
        route = (outgoing, incoming) => {
            if (incoming.headers.authorization === 'Bearer new') {
                events('data: {"price":1}\n\n')(outgoing, incoming);
            } else {
                outgoing.writeHead(401).end('no');
            }
        };
        expect(await feed({ tokens: ['old', 'new'] }).take(1)).toHaveLength(1);
        expect(seen).toHaveLength(2);
    });
});

describe('a stream that fails', () => {
    test('says which status the server answered with', async () => {
        route = (outgoing) => outgoing.writeHead(503).end('busy');
        const failure: unknown = await feed()
            .take(0)
            .catch((error: unknown) => error);
        expect(failure).toMatchObject({ name: 'ApiError', status: 503, body: 'busy' });
    });

    test('says that the answer is not a stream', async () => {
        route = events('{"price":1}', 'application/json');
        expect(await rejectionOf(feed().take(0))).toContain(
            'feed answered with application/json instead of a stream: GET /feed.',
        );
        await closed;
        route = (outgoing) => outgoing.end('x');
        expect(await rejectionOf(feed().take(0))).toContain('with no media type instead');
    });

    test('says that nobody listens there', async () => {
        const message = await rejectionOf(feed({ baseUrl: 'http://127.0.0.1:1' }).take(0));
        expect(message).toContain('feed failed before a response was received');
        expect(message).toContain('refused');
    });

    test('says that the connection broke', async () => {
        route = (outgoing, incoming) => {
            events('data: {"price":1}\n\n')(outgoing, incoming);
            setTimeout(() => incoming.socket.destroy(), 20);
        };
        expect(await rejectionOf(feed().take(2))).toContain('Reading GET /feed');
    });

    test('stops with the reason of the signal, before and while it reads', async () => {
        route = events('data: {"price":1}\n\n');
        const reason = new Error('enough');
        const before = feed({}, { signal: AbortSignal.abort(reason) });
        expect(await rejectionOf(before.take(1))).toBe('enough');
        const controller = new AbortController();
        const read = async (): Promise<void> => {
            for await (const { data } of feed({}, { signal: controller.signal })) {
                expect(data.price).toBe(1);
                controller.abort(reason);
            }
        };
        expect(await rejectionOf(read())).toBe('enough');
    });

    test('refuses the plain call, which would wait for the end', async () => {
        const call = createBinder(definition(), context, {})('feed');
        expect(await rejectionOf(call())).toContain('Read it with `stream`');
        expect(seen).toHaveLength(0);
    });

    test('is not offered by an operation that has none', async () => {
        const { feed: operation } = definition().operations;
        const { method, path, security, response } = operation;
        const plain = { method, path, security, response };
        const bind = createBinder({ ...definition(), operations: { feed: plain } }, context, {});
        expect(await rejectionOf(bind.stream('feed')())).toContain('does not answer with a stream');
    });
});

test('clean-up hears how a stream began, not what is in it', async () => {
    route = (outgoing) => {
        outgoing.writeHead(201, { 'content-type': 'text/event-stream', location: '/feed/7' });
        outgoing.write('data: {"price":1}\n\n');
    };
    const heard: unknown[] = [];
    const observer = () => (outcome: IAnswer | 'not sent' | undefined) => {
        heard.push(outcome);
    };
    const { close } = await createBinder(definition(), context, { observer }).stream('feed')();
    await close();
    expect(heard).toEqual([{ status: 201, location: '/feed/7', body: undefined }]);
});
