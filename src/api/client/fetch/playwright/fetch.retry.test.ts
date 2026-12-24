import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { context, useEchoServer } from '../../../testing/playwright-fetch.ts';
import { createServer, type Server } from 'node:http';
import type { IIdentityHandle, TCredential } from '../../../types/index.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
} from './fetch.ts';

useEchoServer();

/** The last segment of a request's path, which names its route here. */
function lastSegment(input: Request | string | URL): string {
    return new URL(input instanceof Request ? input.url : input).pathname.split('/').at(-1) ?? '';
}

describe('createPlaywrightFetch 401 retry', () => {
    let api: Server;
    let apiOrigin = '';
    let elsewhere: Server;
    let elsewhereOrigin = '';
    /** The tokens that the API accepts. */
    const valid = new Set<string>();
    /** The tokens for which the API closes the connection without an answer. */
    const dropped = new Set<string>();
    /** Authorization headers of every request to the API, newest last. */
    const received: (string | undefined)[] = [];

    beforeAll(async () => {
        elsewhere = createServer((_incoming, outgoing) => {
            outgoing.writeHead(401);
            outgoing.end();
        });
        await new Promise<void>((resolve) => {
            elsewhere.listen(0, '127.0.0.1', resolve);
        });
        const elsewhereAddress = elsewhere.address();
        if (elsewhereAddress === null || typeof elsewhereAddress === 'string') {
            throw new Error('No port.');
        }
        elsewhereOrigin = `http://127.0.0.1:${String(elsewhereAddress.port)}`;
        api = createServer((incoming, outgoing) => {
            received.push(incoming.headers.authorization);
            if ((incoming.url ?? '').startsWith('/to-elsewhere')) {
                outgoing.writeHead(302, { location: `${elsewhereOrigin}/x` });
                outgoing.end();
                return;
            }
            const token = (incoming.headers.authorization ?? '').replace(/^Bearer /u, '');
            if (dropped.has(token)) {
                incoming.socket.destroy();
                return;
            }
            outgoing.writeHead(valid.has(token) ? 200 : 401);
            outgoing.end('{}');
        });
        await new Promise<void>((resolve) => {
            api.listen(0, '127.0.0.1', resolve);
        });
        const address = api.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No port.');
        }
        apiOrigin = `http://127.0.0.1:${String(address.port)}`;
    });

    afterAll(() => {
        api.close();
        elsewhere.close();
    });

    /**
     * An identity with compare-and-refresh: its token changes when it is invalidated, or when the
     * current value is passed back as `rejected`.
     */
    function identity(): { handle: IIdentityHandle; invalidations: string[]; renewals: string[] } {
        let version = 0;
        const invalidations: string[] = [];
        const renewals: string[] = [];
        const current = (credential: string): string => `${credential}-${String(version)}`;
        const handle: IIdentityHandle = {
            name: 'tester',
            token: async (credential = 'default', options) => {
                // A short pause lets concurrent requests overlap.
                await new Promise((resolve) => {
                    setTimeout(resolve, 5);
                });
                if (options?.rejected === current(credential)) {
                    renewals.push(credential);
                    version += 1;
                }
                return current(credential);
            },
            header: async (credential = 'default', options) => {
                if (options?.rejected === `Bearer ${current(credential)}`) {
                    renewals.push(`header:${credential}`);
                    version += 1;
                }
                return Promise.resolve(`Bearer ${current(credential)}`);
            },
            invalidate: async (credential = 'default') => {
                invalidations.push(credential);
                version += 1;
                return Promise.resolve();
            },
            hasToken: () => true,
        };
        return { handle, invalidations, renewals };
    }

    function sender(
        overrides: Partial<IPlaywrightFetchOptions>,
        supplier: TCredential = async ({ identity: who }) => (await who?.token()) ?? '',
    ): TPlaywrightFetch {
        const fetch = createPlaywrightFetch(context, {
            auth: { Bearer: supplier },
            securitySchemes: { Bearer: { type: 'http', scheme: 'bearer' } },
            baseUrl: apiOrigin,
            operations: {
                secured: { method: 'POST', path: '/secured', security: [['Bearer']] },
                open: { method: 'GET', path: '/open', security: [] },
                away: { method: 'GET', path: '/to-elsewhere', security: [['Bearer']] },
            },
            ...overrides,
        });
        const ids: Readonly<Record<string, string>> = {
            secured: 'secured',
            open: 'open',
            'to-elsewhere': 'away',
        };
        return async (input, init) => fetch(input, init, ids[lastSegment(input)]);
    }

    test('retries once with renewed credentials and a replayed body', async () => {
        valid.clear();
        received.length = 0;
        const { handle, invalidations, renewals } = identity();
        const contexts: boolean[] = [];
        const send = sender(
            { credentialContext: { identity: handle, forceRefresh: false } },
            async (credentials) => {
                contexts.push(credentials.forceRefresh);
                return (await credentials.identity?.token()) ?? '';
            },
        );
        valid.add('default-1');
        const response = await send(`${apiOrigin}/secured`, { method: 'POST', body: 'body' });
        expect(response.status).toBe(200);
        expect(received).toEqual(['Bearer default-0', 'Bearer default-1']);
        expect(contexts).toEqual([false, true]);
        expect(renewals).toEqual(['default']);
        expect(invalidations).toEqual([]);
    });

    test('passes back only the values that the first attempt sent, by method', async () => {
        valid.clear();
        const { handle, renewals } = identity();
        const send = sender(
            { credentialContext: { identity: handle, forceRefresh: false } },
            async ({ identity: who, forceRefresh }) => {
                if (who === undefined) {
                    return '';
                }
                const header = await who.header();
                if (forceRefresh) {
                    // Never sent by the first attempt, so nothing to renew.
                    await who.token('other');
                    // The caller's own `rejected` wins.
                    await who.token('extra', { rejected: 'extra-1' });
                }
                return header.replace(/^Bearer /u, '');
            },
        );
        valid.add('default-1');
        expect((await send(`${apiOrigin}/secured`, { method: 'POST' })).status).toBe(200);
        expect(renewals).toEqual(['header:default', 'extra']);
    });

    test('invalidate passes through to the identity on both attempts', async () => {
        valid.clear();
        const { handle, invalidations, renewals } = identity();
        const send = sender(
            { credentialContext: { identity: handle, forceRefresh: false } },
            async ({ identity: who }) => {
                if (who === undefined) {
                    return '';
                }
                await who.invalidate('side');
                return who.token();
            },
        );
        expect((await send(`${apiOrigin}/secured`, { method: 'POST' })).status).toBe(401);
        expect(invalidations).toEqual(['side', 'side']);
        // The token had already changed, so the refused one was not renewed again.
        expect(renewals).toEqual([]);
    });

    test('an observer hears that a retry got no answer, not the first refusal', async () => {
        valid.clear();
        const { handle } = identity();
        const outcomes: unknown[] = [];
        const send = sender({
            credentialContext: { identity: handle, forceRefresh: false },
            observer: () => (outcome) => {
                outcomes.push(outcome);
            },
        });
        dropped.add('default-1');
        const failure: unknown = await send(`${apiOrigin}/secured`, { method: 'POST' })
            .catch((error: unknown) => error)
            .finally(() => {
                dropped.clear();
            });
        expect(failure).toBeInstanceOf(Error);
        expect(received.slice(-2)).toEqual(['Bearer default-0', 'Bearer default-1']);
        // The server may have created something, so clean-up must not take it for refused.
        expect(outcomes).toEqual([undefined]);
    });

    test('hasToken passes through to the identity on both attempts', async () => {
        valid.clear();
        const { handle } = identity();
        const seen: boolean[] = [];
        const send = sender(
            { credentialContext: { identity: handle, forceRefresh: false } },
            async ({ identity: who }) => {
                seen.push(who?.hasToken() === true);
                return who?.token() ?? '';
            },
        );
        await send(`${apiOrigin}/secured`, { method: 'POST' });
        expect(seen).toEqual([true, true]);
    });

    test('concurrent 401s for one token renew it once', async () => {
        valid.clear();
        received.length = 0;
        const { handle, renewals } = identity();
        const send = sender({ credentialContext: { identity: handle, forceRefresh: false } });
        valid.add('default-1');
        const statuses = await Promise.all(
            Array.from(
                { length: 3 },
                async () => (await send(`${apiOrigin}/secured`, { method: 'POST' })).status,
            ),
        );
        expect(statuses).toEqual([200, 200, 200]);
        expect(renewals).toEqual(['default']);
        expect(received.filter((value) => value === 'Bearer default-1')).toHaveLength(3);
    });

    test('retryOnUnauthorized: false returns the 401', async () => {
        valid.clear();
        received.length = 0;
        const { handle } = identity();
        const send = sender({
            credentialContext: { identity: handle, forceRefresh: false },
            retryOnUnauthorized: false,
        });
        expect((await send(`${apiOrigin}/secured`, { method: 'POST' })).status).toBe(401);
        expect(received).toHaveLength(1);
    });

    test('unchanged credentials, no credentials and other origins are not retried', async () => {
        valid.clear();
        received.length = 0;
        const send = sender({}, () => 'static');
        expect((await send(`${apiOrigin}/secured`, { method: 'POST' })).status).toBe(401);
        expect(received).toHaveLength(1);

        received.length = 0;
        expect((await send(`${apiOrigin}/open`)).status).toBe(401);
        expect(received).toHaveLength(1);

        received.length = 0;
        const { handle } = identity();
        const away = sender({ credentialContext: { identity: handle, forceRefresh: false } });
        expect((await away(`${apiOrigin}/to-elsewhere`)).status).toBe(401);
        expect(received).toHaveLength(1);
    });

    test('an abort between the attempts rejects with the reason', async () => {
        valid.clear();
        const controller = new AbortController();
        const reason = new Error('stopped');
        const send = sender({}, ({ forceRefresh }) => {
            if (forceRefresh) {
                controller.abort(reason);
            }
            return forceRefresh ? 'renewed' : 'first';
        });
        const failure = await send(`${apiOrigin}/secured`, {
            method: 'POST',
            signal: controller.signal,
        }).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBe(reason);
    });
});
