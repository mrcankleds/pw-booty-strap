import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { createServer, type Server } from 'node:http';
import { request as playwrightRequest } from '@playwright/test';
import * as z from 'zod';
import type { TSecurityScheme } from '../../../types/index.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
} from './fetch.ts';
import { SECRET, context, useEchoServer } from '../../../testing/playwright-fetch.ts';

useEchoServer();

/** The last segment of a request's path, which names its route here. */
function lastSegment(input: Request | string | URL): string {
    return new URL(input instanceof Request ? input.url : input).pathname.split('/').at(-1) ?? '';
}

describe('createPlaywrightFetch redirects, cancellation and disposal', () => {
    const apiKeyScheme: TSecurityScheme = { type: 'apiKey', in: 'header', name: 'X-API-Key' };
    let other: Server;
    let otherOrigin = '';
    let routes: Server;
    let routesOrigin = '';

    beforeAll(async () => {
        other = createServer((incoming, outgoing) => {
            outgoing.writeHead(200, { 'content-type': 'application/json' });
            outgoing.end(JSON.stringify({ headers: incoming.headers, url: incoming.url }));
        });
        await new Promise<void>((resolve) => {
            other.listen(0, '127.0.0.1', resolve);
        });
        const otherAddress = other.address();
        if (otherAddress === null || typeof otherAddress === 'string') {
            throw new Error('No port.');
        }
        otherOrigin = `http://127.0.0.1:${String(otherAddress.port)}`;

        routes = createServer((incoming, outgoing) => {
            const url = incoming.url ?? '';
            const redirects: Readonly<Record<string, readonly [status: number, location: string]>> =
                {
                    '/v1/to-other': [302, `${otherOrigin}/echo?x=1`],
                    '/v1/to-same': [302, '/v1/echo'],
                    '/v1/see-other': [303, '/v1/echo'],
                    '/v1/moved': [301, '/v1/echo'],
                    '/v1/resent': [307, '/v1/echo'],
                    '/v1/loop': [302, '/v1/loop'],
                };
            const redirect = Object.entries(redirects).find(([path]) => url.startsWith(path))?.[1];
            if (redirect !== undefined) {
                const [status, location] = redirect;
                outgoing.writeHead(status, { location });
                outgoing.end();
            } else if (url.startsWith('/v1/empty')) {
                outgoing.writeHead(200);
                outgoing.end();
            } else if (url.startsWith('/v1/none')) {
                outgoing.writeHead(204);
                outgoing.end();
            } else if (url.startsWith('/v1/slow')) {
                setTimeout(() => {
                    outgoing.writeHead(200);
                    outgoing.end('late');
                }, 400);
            } else {
                outgoing.writeHead(200, { 'content-type': 'application/json' });
                outgoing.end(JSON.stringify({ headers: incoming.headers, url }));
            }
        });
        await new Promise<void>((resolve) => {
            routes.listen(0, '127.0.0.1', resolve);
        });
        const address = routes.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No port.');
        }
        routesOrigin = `http://127.0.0.1:${String(address.port)}`;
    });

    afterAll(() => {
        other.close();
        routes.close();
    });

    function send(more: Pick<IPlaywrightFetchOptions, 'observer'> = {}): TPlaywrightFetch {
        const fetch = createPlaywrightFetch(context, {
            ...more,
            auth: { Scheme: () => SECRET },
            securitySchemes: { Scheme: apiKeyScheme },
            baseUrl: `${routesOrigin}/v1`,
            operations: {
                a: { method: 'GET', path: '/to-other', security: [['Scheme']] },
                b: { method: 'GET', path: '/to-same', security: [['Scheme']] },
                c: { method: 'GET', path: '/loop', security: [['Scheme']] },
                d: { method: 'GET', path: '/slow', security: [['Scheme']] },
                e: { method: 'GET', path: '/empty', security: [] },
                f: { method: 'GET', path: '/none', security: [] },
                g: { method: 'POST', path: '/moved', security: [] },
                h: { method: 'PUT', path: '/see-other', security: [] },
            },
        });
        // Each route has its own operation; the fetch is told which one, as the client does.
        const ids: Readonly<Record<string, string>> = {
            'to-other': 'a',
            'to-same': 'b',
            loop: 'c',
            slow: 'd',
            empty: 'e',
            none: 'f',
            moved: 'g',
            'see-other': 'h',
        };
        return async (input, init) => fetch(input, init, ids[lastSegment(input)]);
    }

    test('a 301 or 302 answer to a POST, and a 303, are followed with GET and no body', async () => {
        for (const [path, method] of [
            ['moved', 'POST'],
            ['see-other', 'PUT'],
        ] as const) {
            const response = await send()(`${routesOrigin}/v1/${path}`, {
                method,
                body: 'payload',
                headers: { 'content-type': 'text/plain' },
            });
            const seen = z
                .object({ headers: z.record(z.string(), z.string()), url: z.string() })
                .parse(await response.json());
            expect(seen.url).toBe('/v1/echo');
            expect(seen.headers['content-type']).toBeUndefined();
            expect(seen.headers['content-length']).toBeUndefined();
        }
    });

    test('a DELETE is repeated only where the address ends in the same item', async () => {
        const seen: string[] = [];
        const items = createServer((incoming, outgoing) => {
            const url = incoming.url ?? '';
            seen.push(`${String(incoming.method)} ${url}`);
            const [, status, location] = /^\/v1\/(\d+)(\/.*)$/u.exec(url) ?? [];
            const target = {
                '/list/7': '/v1/list',
                '/login/7': '/v1/login?next=7',
                '/slash/7': '/v1/slash/7/',
                '/moved/7': '/v2/moved/7',
            }[location ?? ''];
            outgoing.writeHead(target === undefined ? 204 : Number(status), {
                ...(target === undefined ? {} : { location: target }),
            });
            outgoing.end();
        });
        await new Promise<void>((resolve) => {
            items.listen(0, '127.0.0.1', resolve);
        });
        try {
            const address = z.object({ port: z.number() }).parse(items.address());
            const origin = `http://127.0.0.1:${String(address.port)}`;
            for (const [path, status, requests] of [
                ['/v1/301/list/7', 301, []],
                ['/v1/302/list/7', 302, []],
                ['/v1/307/list/7', 307, []],
                ['/v1/308/login/7', 308, []],
                ['/v1/303/list/7', 204, ['GET /v1/list']],
                ['/v1/308/slash/7', 204, ['DELETE /v1/slash/7/']],
                ['/v1/302/moved/7', 204, ['DELETE /v2/moved/7']],
            ] as const) {
                seen.length = 0;
                const response = await send()(`${origin}${path}`, { method: 'DELETE' });
                expect(response.status, path).toBe(status);
                expect(seen).toEqual([`DELETE ${path}`, ...requests]);
            }
        } finally {
            items.close();
        }
    });

    test('an observer is told the answer to the request itself, not to the GET after it', async () => {
        const told: unknown[] = [];
        const observer = () => (outcome: unknown) => told.push(outcome);
        await send({ observer })(`${routesOrigin}/v1/see-other`, { method: 'POST' });
        await send({ observer })(`${routesOrigin}/v1/moved`, { method: 'POST' });
        expect(told).toMatchObject([
            { status: 303, location: '/v1/echo' },
            { status: 301, location: '/v1/echo' },
        ]);
        await send({ observer })(`${routesOrigin}/v1/resent`, { method: 'POST' });
        expect(told[2]).toMatchObject({ status: 200 });
    });

    test('aborting with a non-Error reason rejects with an AbortError, and a late response is disposed', async () => {
        const controller = new AbortController();
        const pending = send()(`${routesOrigin}/v1/slow`, { signal: controller.signal });
        setTimeout(() => {
            controller.abort('plain text');
        }, 50);
        const failure = await pending.then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(DOMException);
        expect(failure).toHaveProperty('name', 'AbortError');
        // Wait for the slow route to answer, so that the late response reaches the cleanup.
        await new Promise((resolve) => {
            setTimeout(resolve, 500);
        });
    });

    test('a cross-origin redirect drops the injected API key and supplied credentials', async () => {
        const response = await send()(`${routesOrigin}/v1/to-other`, {
            headers: { authorization: 'Bearer caller', cookie: 'a=b' },
        });
        const seen = z
            .object({ headers: z.record(z.string(), z.string()) })
            .parse(await response.json());
        expect(seen.headers['x-api-key']).toBeUndefined();
        expect(seen.headers['authorization']).toBeUndefined();
        expect(seen.headers['cookie']).toBeUndefined();
    });

    test('a same-origin redirect keeps the API key', async () => {
        const response = await send()(`${routesOrigin}/v1/to-same`);
        const seen = z
            .object({ headers: z.record(z.string(), z.string()) })
            .parse(await response.json());
        expect(seen.headers['x-api-key']).toBe(SECRET);
    });

    test('redirect manual returns the 3xx; error throws a TypeError', async () => {
        const manual = await send()(`${routesOrigin}/v1/to-other`, { redirect: 'manual' });
        expect(manual.status).toBe(302);
        const failure = await send()(`${routesOrigin}/v1/to-other`, { redirect: 'error' }).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(TypeError);
        expect(String(failure)).not.toContain(SECRET);
    });

    test('a redirect loop stops with a TypeError', async () => {
        const failure = await send()(`${routesOrigin}/v1/loop`).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(TypeError);
    });

    test('an already aborted signal throws its reason before any work', async () => {
        const reason = new Error('stop');
        const failure = await send()(`${routesOrigin}/v1/slow`, {
            signal: AbortSignal.abort(reason),
        }).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBe(reason);
    });

    test('aborting mid-flight rejects with the reason', async () => {
        const reason = new Error('cancelled');
        const controller = new AbortController();
        const pending = send()(`${routesOrigin}/v1/slow`, { signal: controller.signal });
        setTimeout(() => {
            controller.abort(reason);
        }, 50);
        const failure = await pending.then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBe(reason);
    });

    test('disposes every native response, including intermediate ones', async () => {
        const original = context.fetch.bind(context);
        const disposals: ReturnType<typeof spyOn>[] = [];
        const spy = spyOn(context, 'fetch').mockImplementation(async (...args) => {
            const native = await original(...args);
            disposals.push(spyOn(native, 'dispose'));
            return native;
        });
        try {
            await (await send()(`${routesOrigin}/v1/to-same`)).text();
        } finally {
            spy.mockRestore();
        }
        expect(disposals).toHaveLength(2);
        for (const dispose of disposals) {
            expect(dispose).toHaveBeenCalled();
        }
    });

    test('bodyless and zero-byte responses have a null body', async () => {
        expect((await send()(`${routesOrigin}/v1/none`)).body).toBeNull();
        expect((await send()(`${routesOrigin}/v1/empty`)).body).toBeNull();
    });
});

describe('createPlaywrightFetch query credentials across redirects', () => {
    const servers: Server[] = [];
    /** The raw URL of every request, as `<server> <url>`, oldest first. */
    const seen: string[] = [];
    /** Where each `<server><path>` redirects to; anything else answers 200. */
    const hops = new Map<string, (query: string) => string>();
    let apiOrigin = '';
    let awayOrigin = '';
    let thirdOrigin = '';

    /** Starts a server that records the request, then follows `hops`. */
    async function listen(name: string): Promise<string> {
        const started = createServer((incoming, outgoing) => {
            const url = incoming.url ?? '';
            seen.push(`${name} ${url}`);
            const queryAt = url.indexOf('?');
            const path = queryAt === -1 ? url : url.slice(0, queryAt);
            const hop = hops.get(`${name}${path}`);
            if (hop === undefined) {
                outgoing.writeHead(200);
            } else {
                const query = queryAt === -1 ? '' : url.slice(queryAt);
                outgoing.writeHead(302, { location: hop(query) });
            }
            outgoing.end();
        });
        servers.push(started);
        await new Promise<void>((resolve) => {
            started.listen(0, '127.0.0.1', resolve);
        });
        const address = started.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No port.');
        }
        return `http://127.0.0.1:${String(address.port)}`;
    }

    beforeAll(async () => {
        apiOrigin = await listen('api');
        awayOrigin = await listen('away');
        thirdOrigin = await listen('third');
    });

    afterAll(() => {
        for (const started of servers) {
            started.close();
        }
    });

    beforeEach(() => {
        seen.length = 0;
        hops.clear();
    });

    /** Requests `/start`, where `secured` injects the key and otherwise the caller supplies it. */
    async function start(query: string, secured: boolean): Promise<void> {
        const send = createPlaywrightFetch(context, {
            auth: { Key: () => SECRET },
            securitySchemes: {
                Key: { type: 'apiKey', in: 'query', name: 'api_key' },
                Other: { type: 'apiKey', in: 'query', name: 'access key' },
            },
            baseUrl: apiOrigin,
            operations: {
                start: { method: 'GET', path: '/start', security: secured ? [['Key']] : [] },
            },
        });
        await send(`${apiOrigin}/start${query}`, undefined, 'start');
    }

    test('drops an injected key and keeps unrelated parameters', async () => {
        hops.set('api/start', (query) => `${awayOrigin}/land${query}`);
        await start('?lang=en', true);
        expect(seen).toEqual([`api /start?lang=en&api_key=${SECRET}`, 'away /land?lang=en']);
    });

    test('drops a query that held only the key', async () => {
        hops.set('api/start', (query) => `${awayOrigin}/land${query}`);
        await start('', true);
        expect(seen.at(-1)).toBe('away /land');
    });

    test('drops every value of every key that the caller supplied', async () => {
        hops.set('api/start', (query) => `${awayOrigin}/land${query}`);
        await start('?api_key=one&lang=en&api_key=two&access+key=three&api_key', false);
        expect(seen.at(-1)).toBe('away /land?lang=en');
    });

    test('recognises a key whose name is percent-encoded or differs in case', async () => {
        hops.set(
            'api/start',
            () => `${awayOrigin}/land?api%5Fkey=one&API_KEY=two&access%20key=three&lang=en`,
        );
        await start('', true);
        expect(seen.at(-1)).toBe('away /land?lang=en');
    });

    test('leaves the encoding and order of other parameters untouched', async () => {
        // Re-encoding would invalidate a signed URL, such as a redirect to object storage.
        const signed = 'sig=a%2Fb%20c~&plus=1+1&flag';
        hops.set('api/start', () => `${awayOrigin}/land?${signed}&api_key=${SECRET}`);
        await start('', true);
        expect(seen.at(-1)).toBe(`away /land?${signed}`);
    });

    test('drops a key that a later hop of the chain adds again', async () => {
        hops.set('api/start', (query) => `${awayOrigin}/first${query}`);
        hops.set('away/first', () => `/second?step=2&api_key=${SECRET}`);
        hops.set('away/second', () => `${thirdOrigin}/land?step=3&api_key=${SECRET}`);
        await start('?step=1', true);
        expect(seen.slice(1)).toEqual([
            'away /first?step=1',
            'away /second?step=2',
            'third /land?step=3',
        ]);
    });

    test('disposes the temporary contexts when a hop fails, or the call is aborted', async () => {
        const original = playwrightRequest.newContext.bind(playwrightRequest);
        const disposals: ReturnType<typeof spyOn>[] = [];
        const spy = spyOn(playwrightRequest, 'newContext').mockImplementation(async (...args) => {
            const created = await original(...args);
            disposals.push(spyOn(created, 'dispose'));
            return created;
        });
        const controller = new AbortController();
        const send = createPlaywrightFetch(context, {
            auth: {},
            operations: {},
            baseUrl: apiOrigin,
        });
        try {
            hops.set('api/start', () => 'http://127.0.0.1:1/refused');
            const refused = await send(`${apiOrigin}/start`).then(
                () => undefined,
                (error: unknown) => error,
            );
            expect(String(refused)).toContain('failed');

            hops.set('api/start', () => `${awayOrigin}/land`);
            hops.set('away/land', () => {
                controller.abort();
                return '/never';
            });
            const aborted = await send(`${apiOrigin}/start`, { signal: controller.signal }).then(
                () => undefined,
                (error: unknown) => error,
            );
            expect(aborted).toBeInstanceOf(DOMException);
        } finally {
            spy.mockRestore();
        }
        expect(disposals).toHaveLength(2);
        for (const dispose of disposals) {
            expect(dispose).toHaveBeenCalled();
        }
    });

    test('an invalid URL, Location or credential fails without quoting it', async () => {
        hops.set('api/start', () => 'http://[hidden-location');
        const send = createPlaywrightFetch(context, {
            auth: { Token: () => 'hidden-token\nsecond-line' },
            securitySchemes: { Token: { type: 'http', scheme: 'bearer' } },
            baseUrl: apiOrigin,
            operations: { secured: { method: 'GET', path: '/secured', security: [['Token']] } },
        });
        for (const [url, expected] of [
            ['http://[hidden-url', 'could not be built'],
            [`${apiOrigin}/start`, 'invalid Location'],
            [`${apiOrigin}/secured`, '"Token" cannot be sent'],
        ] as const) {
            const id = url.endsWith('/secured') ? 'secured' : undefined;
            const failure = await send(url, undefined, id).then(
                () => undefined,
                (error: unknown) => error,
            );
            expect(String(failure)).toContain(expected);
            expect(String(failure)).not.toContain('hidden');
        }
    });

    test('disposes a temporary context that arrives after an abort', async () => {
        hops.set('api/start', () => `${awayOrigin}/land`);
        const original = playwrightRequest.newContext.bind(playwrightRequest);
        const controller = new AbortController();
        const disposed = Promise.withResolvers<undefined>();
        const spy = spyOn(playwrightRequest, 'newContext').mockImplementation(async (...args) => {
            controller.abort();
            const created = await original(...args);
            const dispose = created.dispose.bind(created);
            created.dispose = async () => {
                await dispose();
                disposed.resolve(undefined);
            };
            return created;
        });
        try {
            const send = createPlaywrightFetch(context, {
                auth: {},
                operations: {},
                baseUrl: apiOrigin,
            });
            const failure = await send(`${apiOrigin}/start`, { signal: controller.signal }).then(
                () => undefined,
                (error: unknown) => error,
            );
            expect(failure).toBeInstanceOf(DOMException);
            await disposed.promise;
        } finally {
            spy.mockRestore();
        }
    });

    test('keeps the key within the origin until a hop leaves it', async () => {
        hops.set('api/start', (query) => `/next${query}`);
        hops.set('api/next', (query) => `${awayOrigin}/land${query}`);
        await start('', true);
        expect(seen.slice(1)).toEqual([`api /next?api_key=${SECRET}`, 'away /land']);
    });
});
