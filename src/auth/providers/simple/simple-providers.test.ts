import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    FakeOAuthServer,
    type IFakeRequest,
    type IFakeResponse,
} from '../../testing/FakeOAuthServer.ts';
import { signJwt } from '../jwt.ts';
import { env } from '../../define.ts';
import type { IToken, ITokenProviderContext } from '../../types.ts';
import { basicCredentials } from './basic-credentials.ts';
import { customToken } from './custom-token.ts';
import { loginRequest } from '../login-request.ts';
import { staticToken } from './static-token.ts';
import { rejectionOf } from '../../../lib/testing/rejection-of.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';

const CONTEXT: ITokenProviderContext = {
    fetch: globalThis.fetch,
    log: { debug: () => undefined, warn: () => undefined },
};
let answer: (request: IFakeRequest) => IFakeResponse = () => ({});
let server: FakeOAuthServer;
let directory: string;

beforeAll(async () => {
    server = await FakeOAuthServer.start((request) => answer(request));
    directory = await mkdtemp(join(tmpdir(), 'pb-providers-'));
});
afterAll(async () => {
    await server.stop();
    await removeFolder(directory);
});

describe('staticToken', () => {
    test('returns the secret, memory only, non-expiring', async () => {
        const provider = staticToken('pat-123');
        expect(provider.persist).toBe(false);
        expect(await provider.acquire(CONTEXT)).toEqual({
            accessToken: 'pat-123',
            tokenType: 'Bearer',
        });
    });

    test('takes expiry from a JWT exp, otherwise maxAge', async () => {
        const jwt = await signJwt({ algorithm: 'HS256', key: 'k', maxAge: 100_000 });
        expect((await staticToken(jwt).acquire(CONTEXT)).expiresAt).toBeGreaterThan(
            Date.now() + 90_000,
        );
        const timed = await staticToken('opaque', { maxAge: 1000, tokenType: 'Token' }).acquire(
            CONTEXT,
        );
        expect(timed.tokenType).toBe('Token');
        expect(timed.expiresAt).toBeLessThanOrEqual(Date.now() + 1000);
    });

    test('fails by name when the variable is missing', async () => {
        expect(await rejectionOf(staticToken(env('PB_TEST_NOT_SET')).acquire(CONTEXT))).toContain(
            'PB_TEST_NOT_SET',
        );
    });
});

describe('basicCredentials', () => {
    test('joins username and password as a Basic token', async () => {
        const provider = basicCredentials({ username: 'bob', password: () => 'pw' });
        expect(provider.persist).toBe(false);
        expect(await provider.acquire(CONTEXT)).toEqual({
            accessToken: 'bob:pw',
            tokenType: 'Basic',
        });
    });

    test('rejects a missing password', async () => {
        expect(
            await rejectionOf(
                basicCredentials({ username: 'bob', password: () => undefined }).acquire(CONTEXT),
            ),
        ).toContain('basic password');
    });
});

describe('loginRequest', () => {
    const url = (): string => `${server.origin}/login`;

    test('extracts from JSON by path and sends a JSON body with secrets', async () => {
        answer = () => ({ json: { data: { token: 'jt' } } });
        const provider = loginRequest({
            url: url(),
            body: { user: 'u', pass: () => 'p' },
            extract: { json: 'data.token' },
            maxAge: 60_000,
        });
        const token = await provider.acquire(CONTEXT);
        expect(token.accessToken).toBe('jt');
        expect(token.expiresAt).toBeGreaterThan(Date.now());
        const request = server.requests.at(-1);
        expect(request?.method).toBe('POST');
        expect(JSON.parse(request?.body ?? '') as unknown).toEqual({ user: 'u', pass: 'p' });
        expect(provider.persist).toBe(true);
    });

    test('extracts from a header, stripping Bearer', async () => {
        answer = () => ({ headers: { 'x-token': 'Bearer abc' } });
        const token = await loginRequest({
            url: url(),
            method: 'GET',
            headers: { 'x-a': '1' },
            extract: { header: 'x-token' },
        }).acquire(CONTEXT);
        expect(token.accessToken).toBe('abc');
        expect(server.requests.at(-1)?.method).toBe('GET');
        expect(server.requests.at(-1)?.headers['x-a']).toBe('1');
    });

    test('extracts from a cookie and with a function', async () => {
        answer = () => ({
            headers: { 'set-cookie': ['a=1; Path=/', 'sid=cookie-token; HttpOnly'] },
        });
        expect(
            (await loginRequest({ url: url(), extract: { cookie: 'sid' } }).acquire(CONTEXT))
                .accessToken,
        ).toBe('cookie-token');
        const viaFunction = loginRequest({
            url: url(),
            extract: (response) => response.headers.get('set-cookie') ?? '',
        });
        expect((await viaFunction.acquire(CONTEXT)).accessToken).toContain('sid=');
    });

    test('treats a non-JSON body as a missing token', async () => {
        answer = () => ({ headers: { 'content-type': 'text/plain' } });
        const provider = loginRequest({ url: url(), extract: { json: 'token' } });
        expect(await rejectionOf(provider.acquire(CONTEXT))).toContain('did not contain a token');
    });

    test('fails with status only, or when the token is missing', async () => {
        answer = () => ({ status: 403, json: { secret: 'LEAK' } });
        const failure = await loginRequest({ url: url(), extract: { json: 'x' } })
            .acquire(CONTEXT)
            .catch((error: unknown) => error);
        expect(String(failure)).toContain('status 403');
        expect(String(failure)).not.toContain('LEAK');
        answer = () => ({ json: { other: 1 } });
        expect(
            await rejectionOf(
                loginRequest({ url: url(), extract: { json: 'x.y' } }).acquire(CONTEXT),
            ),
        ).toContain('did not contain a token');
        answer = () => ({});
        expect(
            await rejectionOf(
                loginRequest({ url: url(), extract: { json: 'x' } }).acquire(CONTEXT),
            ),
        ).toContain('did not contain a token');
        expect(
            await rejectionOf(
                loginRequest({ url: url(), extract: { cookie: 'nope' } }).acquire(CONTEXT),
            ),
        ).toContain('did not contain a token');
    });
});

describe('loginRequest transport', () => {
    test('warns when credentials would go over plain http to another host', async () => {
        const warnings: string[] = [];
        const refused = Object.assign(async () => Promise.reject(new Error('offline')), {
            preconnect: () => undefined,
        });
        const provider = loginRequest({
            url: 'http://login.example.test/session',
            body: { password: 'pw' },
            extract: { json: 'token' },
        });
        const failure = await rejectionOf(
            provider.acquire({
                fetch: refused,
                log: { debug: () => undefined, warn: (message) => warnings.push(message) },
            }),
        );
        expect(failure).toBe('offline');
        expect(warnings).toEqual([
            'Token request to login.example.test uses plain http, so credentials are sent unencrypted.',
        ]);
    });
});

describe('customToken', () => {
    test('defaults to memory only with no refresh', async () => {
        const provider = customToken(async () =>
            Promise.resolve({ accessToken: 'c', tokenType: 'Bearer' }),
        );
        expect(provider.persist).toBe(false);
        expect('refresh' in provider).toBe(false);
        expect(provider.fingerprint).toEqual([]);
        expect((await provider.acquire(CONTEXT)).accessToken).toBe('c');
    });

    test('passes through refresh, persist and fingerprint', async () => {
        const refresh = async (token: IToken): Promise<IToken> =>
            Promise.resolve({ ...token, accessToken: 'r' });
        const provider = customToken(
            async () => Promise.resolve({ accessToken: 'c', tokenType: 'Bearer' }),
            {
                refresh,
                persist: true,
                fingerprint: ['v1'],
            },
        );
        expect(provider.persist).toBe(true);
        expect(provider.fingerprint).toEqual(['v1']);
        expect(
            (await provider.refresh?.({ accessToken: 'c', tokenType: 'Bearer' }, CONTEXT))
                ?.accessToken,
        ).toBe('r');
    });
});
