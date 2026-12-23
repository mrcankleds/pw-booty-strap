import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import {
    FakeOAuthServer,
    type IFakeRequest,
    type IFakeResponse,
} from '../../testing/FakeOAuthServer.ts';
import { jwt, signJwt } from '../jwt.ts';
import { TokenEndpointError } from './TokenEndpointError.ts';
import { env } from '../../define.ts';
import type { IToken, ITokenProviderContext } from '../../types.ts';
import * as oauth2 from './oauth2.ts';
import { rejectionOf } from '../../../lib/testing/rejection-of.ts';

/** What the next token request should answer with. */
let answer: (request: IFakeRequest) => IFakeResponse = () => ({ json: { access_token: 'a' } });
let server: FakeOAuthServer;
const WARNINGS: string[] = [];
const CONTEXT: ITokenProviderContext = {
    fetch: globalThis.fetch,
    log: { debug: () => undefined, warn: (message) => WARNINGS.push(message) },
};

beforeAll(async () => {
    server = await FakeOAuthServer.start((request) => answer(request));
});
afterAll(async () => {
    await server.stop();
});

/** A fetch that answers every request with a token, without touching the network. */
function stubFetch(): typeof globalThis.fetch {
    return Object.assign(async () => Promise.resolve(Response.json({ access_token: 'tok' })), {
        preconnect: () => undefined,
    });
}

/** The form fields of the last request. */
function lastForm(): URLSearchParams {
    return new URLSearchParams(server.requests.at(-1)?.body ?? '');
}

/** The `Authorization` header of the last request. */
function lastAuthorization(): string | undefined {
    return server.requests.at(-1)?.headers.authorization;
}

const BASE = { clientId: 'my client', clientSecret: 's p&c' };

describe('client authentication', () => {
    test('basic form-urlencodes id and secret before base64', async () => {
        answer = () => ({ json: { access_token: 'tok', token_type: 'bearer', expires_in: 60 } });
        const provider = oauth2.clientCredentials({
            ...BASE,
            tokenUrl: `${server.origin}/token`,
            scope: 'read write',
            audience: 'https://api',
            extraParams: { resource: 'r1', scope: 'ignored' },
        });
        const before = Date.now();
        const token = await provider.acquire(CONTEXT);
        expect(token.accessToken).toBe('tok');
        expect(token.tokenType).toBe('bearer');
        expect(token.expiresAt).toBeGreaterThanOrEqual(before + 60_000);
        const expected = Buffer.from('my+client:s+p%26c').toString('base64');
        expect(lastAuthorization()).toBe(`Basic ${expected}`);
        expect(server.requests.at(-1)?.headers['content-type']).toBe(
            'application/x-www-form-urlencoded',
        );
        expect(Object.fromEntries(lastForm())).toEqual({
            grant_type: 'client_credentials',
            scope: 'read write',
            audience: 'https://api',
            resource: 'r1',
        });
    });

    test('body sends client_id and client_secret', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        await oauth2
            .clientCredentials({ ...BASE, clientAuth: 'body', tokenUrl: `${server.origin}/token` })
            .acquire(CONTEXT);
        expect(lastAuthorization()).toBeUndefined();
        expect(lastForm().get('client_id')).toBe('my client');
        expect(lastForm().get('client_secret')).toBe('s p&c');
    });

    test('defaults to body without a secret (public client)', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        await oauth2
            .clientCredentials({ clientId: 'pub', tokenUrl: `${server.origin}/token` })
            .acquire(CONTEXT);
        expect(lastForm().get('client_id')).toBe('pub');
        expect(lastForm().has('client_secret')).toBe(false);
    });

    test('private_key_jwt sends a signed assertion', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
        await oauth2
            .clientCredentials({
                clientId: 'svc',
                clientAuth: 'private_key_jwt',
                privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
                tokenUrl: `${server.origin}/token`,
            })
            .acquire(CONTEXT);
        const form = lastForm();
        expect(form.get('client_assertion_type')).toBe(
            'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        );
        const payload = JSON.parse(
            Buffer.from(
                (form.get('client_assertion') ?? '').split('.')[1] ?? '',
                'base64url',
            ).toString(),
        ) as Record<string, unknown>;
        expect(payload['iss']).toBe('svc');
        expect(payload['sub']).toBe('svc');
        expect(payload['aud']).toBe(`${server.origin}/token`);
        expect(typeof payload['jti']).toBe('string');
        expect(lastAuthorization()).toBeUndefined();
    });

    test('rejects missing credentials for the chosen method', () => {
        const tokenUrl = `${server.origin}/token`;
        expect(() =>
            oauth2.clientCredentials({ clientId: 'a', clientAuth: 'basic', tokenUrl }),
        ).toThrow(/clientSecret/u);
        expect(() =>
            oauth2.clientCredentials({ clientId: 'a', clientAuth: 'private_key_jwt', tokenUrl }),
        ).toThrow(/privateKey/u);
    });

    test('reports a missing environment variable by name only', async () => {
        const provider = oauth2.clientCredentials({
            clientId: 'a',
            clientSecret: env('PB_TEST_MISSING_SECRET'),
            tokenUrl: `${server.origin}/token`,
        });
        expect(await rejectionOf(provider.acquire(CONTEXT))).toContain('PB_TEST_MISSING_SECRET');
    });
});

describe('grants', () => {
    const tokenUrl = (): string => `${server.origin}/token`;

    test('password', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        await oauth2
            .password({ ...BASE, tokenUrl: tokenUrl(), username: 'u', password: () => 'p' })
            .acquire(CONTEXT);
        expect(Object.fromEntries(lastForm())).toEqual({
            grant_type: 'password',
            username: 'u',
            password: 'p',
        });
    });

    test('refreshToken', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        await oauth2
            .refreshToken({ ...BASE, tokenUrl: tokenUrl(), refreshToken: 'seed' })
            .acquire(CONTEXT);
        expect(Object.fromEntries(lastForm())).toEqual({
            grant_type: 'refresh_token',
            refresh_token: 'seed',
        });
    });

    test('jwtBearer with a literal and with a jwt provider', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        await oauth2
            .jwtBearer({ ...BASE, tokenUrl: tokenUrl(), assertion: 'a.b.c' })
            .acquire(CONTEXT);
        expect(lastForm().get('assertion')).toBe('a.b.c');
        expect(lastForm().get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
        const minted = jwt({
            algorithm: 'HS256',
            key: 'k',
            maxAge: 30_000,
            claims: { iss: 'svc' },
        });
        const provider = oauth2.jwtBearer({ ...BASE, tokenUrl: tokenUrl(), assertion: minted });
        await provider.acquire(CONTEXT);
        expect(lastForm().get('assertion')?.split('.')).toHaveLength(3);
        expect(provider.fingerprint).toContain('k');
    });
});

describe('expiry', () => {
    const url = (): string => `${server.origin}/token`;
    const run = async (json: unknown, maxAge?: number): Promise<IToken> => {
        answer = () => ({ json });
        return oauth2
            .clientCredentials({
                clientId: 'a',
                tokenUrl: url(),
                ...(maxAge === undefined ? {} : { maxAge }),
            })
            .acquire(CONTEXT);
    };

    test('expires_in beats JWT exp and maxAge', async () => {
        const accessToken = await signJwt({ algorithm: 'HS256', key: 'k', maxAge: 10_000_000 });
        const token = await run({ access_token: accessToken, expires_in: '30' }, 5000);
        expect(token.expiresAt).toBeLessThan(Date.now() + 31_000);
    });

    test('JWT exp beats maxAge', async () => {
        const accessToken = await signJwt({ algorithm: 'HS256', key: 'k', maxAge: 100_000 });
        const token = await run({ access_token: accessToken }, 5000);
        expect(token.expiresAt).toBeGreaterThan(Date.now() + 90_000);
    });

    test('maxAge, then none', async () => {
        expect((await run({ access_token: 'opaque' }, 5000)).expiresAt).toBeLessThanOrEqual(
            Date.now() + 5000,
        );
        expect((await run({ access_token: 'opaque' })).expiresAt).toBeUndefined();
    });

    test('keeps refresh_token, id_token and scope', async () => {
        const token = await run({
            access_token: 'a',
            refresh_token: 'r',
            id_token: 'i',
            scope: 's',
        });
        expect(token).toEqual({
            accessToken: 'a',
            tokenType: 'Bearer',
            refreshToken: 'r',
            idToken: 'i',
            scope: 's',
        });
    });
});

describe('errors', () => {
    const url = (): string => `${server.origin}/token`;

    test('carries only status and a recognised error code', async () => {
        answer = () => ({
            status: 401,
            json: {
                error: 'invalid_client',
                error_description: 'bad client',
                access_token: 'LEAK',
                debug: 'LEAK',
            },
        });
        const provider = oauth2.clientCredentials({
            clientId: 'a',
            clientSecret: 'TOPSECRET',
            tokenUrl: url(),
        });
        const failure = await provider.acquire(CONTEXT).catch((error: unknown) => error);
        expect(failure).toBeInstanceOf(TokenEndpointError);
        if (!(failure instanceof TokenEndpointError)) {
            return;
        }
        expect(failure.status).toBe(401);
        expect(failure.code).toBe('invalid_client');
        expect(failure.message).toBe('Token request failed with status 401 (invalid_client).');
        expect(JSON.stringify(failure)).not.toContain('bad client');
        expect(failure.message).not.toContain('LEAK');
        expect(failure.message).not.toContain('TOPSECRET');
    });

    test('copes with a non-JSON failure', async () => {
        answer = () => ({ status: 502 });
        expect(
            await rejectionOf(
                oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() }).acquire(CONTEXT),
            ),
        ).toContain('Token request failed with status 502.');
    });

    test('rejects a success without access_token', async () => {
        answer = () => ({ json: { token_type: 'Bearer' } });
        expect(
            await rejectionOf(
                oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() }).acquire(CONTEXT),
            ),
        ).toContain('no access_token');
    });
});

describe('refresh', () => {
    const url = (): string => `${server.origin}/token`;
    const stale: IToken = { accessToken: 'old', tokenType: 'Bearer', refreshToken: 'r1' };

    test('uses the refresh_token grant and keeps the old refresh token', async () => {
        answer = () => ({ json: { access_token: 'new' } });
        const provider = oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() });
        const token = await provider.refresh?.(stale, CONTEXT);
        expect(token).toEqual({ accessToken: 'new', tokenType: 'Bearer', refreshToken: 'r1' });
        expect(lastForm().get('grant_type')).toBe('refresh_token');
        expect(lastForm().get('refresh_token')).toBe('r1');
    });

    test('falls back to acquire when refreshing fails', async () => {
        answer = (request) =>
            new URLSearchParams(request.body).get('grant_type') === 'refresh_token'
                ? { status: 400, json: { error: 'invalid_grant' } }
                : { json: { access_token: 'fresh' } };
        const provider = oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() });
        const token = await provider.refresh?.(stale, CONTEXT);
        expect(token?.accessToken).toBe('fresh');
        expect(lastForm().get('grant_type')).toBe('client_credentials');
    });

    test('rethrows an abort instead of requesting a new token', async () => {
        const controller = new AbortController();
        const provider = oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() });
        const before = server.requests.length;
        controller.abort();
        const message = await rejectionOf(
            provider.refresh?.(
                { accessToken: 'old', tokenType: 'Bearer', refreshToken: 'r' },
                { ...CONTEXT, signal: controller.signal },
            ) ?? Promise.resolve(),
        );
        expect(message).not.toBe('');
        expect(server.requests.length).toBe(before);
    });

    test('uses the context clock for the expiry', async () => {
        answer = () => ({ json: { access_token: 'x', expires_in: 100 } });
        const provider = oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() });
        const token = await provider.acquire({ ...CONTEXT, now: () => 5_000 });
        expect(token.expiresAt).toBe(105_000);
    });

    test('acquires when there is no refresh token', async () => {
        answer = () => ({ json: { access_token: 'fresh' } });
        const provider = oauth2.clientCredentials({ clientId: 'a', tokenUrl: url() });
        await provider.refresh?.({ accessToken: 'old', tokenType: 'Bearer' }, CONTEXT);
        expect(lastForm().get('grant_type')).toBe('client_credentials');
    });
});

describe('OIDC discovery', () => {
    test('finds the token endpoint once and memoises it', async () => {
        answer = (request) =>
            request.path === '/.well-known/openid-configuration'
                ? { json: { issuer: server.origin, token_endpoint: `${server.origin}/oidc/token` } }
                : { json: { access_token: 'tok' } };
        const before = server.requests.length;
        const provider = oauth2.clientCredentials({ clientId: 'a', issuer: `${server.origin}/` });
        await provider.acquire(CONTEXT);
        await provider.acquire(CONTEXT);
        const paths = server.requests.slice(before).map((request) => request.path);
        expect(paths).toEqual(['/.well-known/openid-configuration', '/oidc/token', '/oidc/token']);
    });

    test('fails clearly and retries after a failure', async () => {
        const provider = oauth2.clientCredentials({ clientId: 'a', issuer: server.origin });
        answer = () => ({ status: 404 });
        expect(await rejectionOf(provider.acquire(CONTEXT))).toContain(
            'discovery failed with status 404',
        );
        answer = () => ({ json: {} });
        expect(await rejectionOf(provider.acquire(CONTEXT))).toContain('no token_endpoint');
        answer = () => ({
            json: { issuer: 'https://evil.example', token_endpoint: `${server.origin}/t` },
        });
        expect(await rejectionOf(provider.acquire(CONTEXT))).toContain('issuer does not match');
        answer = () => ({ json: { token_endpoint: `${server.origin}/t` } });
        expect(await rejectionOf(provider.acquire(CONTEXT))).toContain('issuer does not match');
        answer = (request) =>
            request.path.startsWith('/.well')
                ? { json: { issuer: server.origin, token_endpoint: `${server.origin}/t` } }
                : { json: { access_token: 'ok' } };
        expect((await provider.acquire(CONTEXT)).accessToken).toBe('ok');
    });
});

describe('transport warning', () => {
    test('warns about plain http to a remote host, naming only the host', async () => {
        WARNINGS.length = 0;
        const fetch = stubFetch();
        const provider = oauth2.clientCredentials({
            clientId: 'a',
            tokenUrl: 'http://idp.example.test/token?x=1',
        });
        await provider.acquire({ ...CONTEXT, fetch });
        expect(WARNINGS).toHaveLength(1);
        expect(WARNINGS[0]).toContain('idp.example.test');
        expect(WARNINGS[0]).not.toContain('x=1');
    });

    test('stays quiet for loopback and https', async () => {
        WARNINGS.length = 0;
        const fetch = stubFetch();
        for (const tokenUrl of [
            'http://127.0.0.1:1/t',
            'http://localhost/t',
            'http://[::1]/t',
            'https://idp.example.test/t',
            'not a url',
        ]) {
            await oauth2
                .clientCredentials({ clientId: 'a', tokenUrl })
                .acquire({ ...CONTEXT, fetch });
        }
        expect(WARNINGS).toEqual([]);
    });
});

describe('endpoint and client id from the environment', () => {
    const urlVar = 'PB_TEST_OAUTH_URL';
    const idVar = 'PB_TEST_OAUTH_CLIENT_ID';
    afterEach(() => {
        Reflect.deleteProperty(process.env, urlVar);
        Reflect.deleteProperty(process.env, idVar);
    });

    test('reads tokenUrl and clientId only when a token is needed', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        const provider = oauth2.clientCredentials({
            tokenUrl: env(urlVar),
            clientId: env(idVar),
            clientSecret: 's',
        });
        process.env[urlVar] = `${server.origin}/from-env`;
        process.env[idVar] = 'env-client';
        await provider.acquire(CONTEXT);
        expect(server.requests.at(-1)?.path).toBe('/from-env');
        expect(lastAuthorization()).toBe(`Basic ${Buffer.from('env-client:s').toString('base64')}`);
    });

    test('sends a clientId from the environment in the body and in the assertion', async () => {
        answer = () => ({ json: { access_token: 'tok' } });
        process.env[idVar] = 'env-client';
        const tokenUrl = `${server.origin}/token`;
        await oauth2.clientCredentials({ tokenUrl, clientId: env(idVar) }).acquire(CONTEXT);
        expect(lastForm().get('client_id')).toBe('env-client');
        const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
        await oauth2
            .clientCredentials({
                tokenUrl,
                clientId: env(idVar),
                clientAuth: 'private_key_jwt',
                privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
            })
            .acquire(CONTEXT);
        expect(lastForm().get('client_id')).toBe('env-client');
        const claims = (lastForm().get('client_assertion') ?? '').split('.')[1] ?? '';
        expect(Buffer.from(claims, 'base64url').toString()).toContain('"iss":"env-client"');
    });

    test('discovers from an issuer in the environment', async () => {
        answer = (request) =>
            request.path.startsWith('/.well')
                ? { json: { issuer: server.origin, token_endpoint: `${server.origin}/found` } }
                : { json: { access_token: 'tok' } };
        const provider = oauth2.clientCredentials({ issuer: env(urlVar), clientId: 'a' });
        process.env[urlVar] = `${server.origin}/`;
        await provider.acquire(CONTEXT);
        expect(server.requests.at(-1)?.path).toBe('/found');
    });

    test('names the unset variable, and sends nothing', async () => {
        const tokenUrl = `${server.origin}/token`;
        const before = server.requests.length;
        for (const options of [
            { tokenUrl: env(urlVar), clientId: 'a' },
            { issuer: env(urlVar), clientId: 'a' },
            { tokenUrl, clientId: env(idVar) },
        ]) {
            const message = await rejectionOf(oauth2.clientCredentials(options).acquire(CONTEXT));
            expect(message).toMatch(/Missing environment variable PB_TEST_OAUTH/u);
        }
        expect(server.requests.length).toBe(before);
    });

    test('warns about a remote http URL or issuer from the environment', async () => {
        WARNINGS.length = 0;
        process.env[urlVar] = 'http://idp.example.test/token?x=1';
        const fetch = stubFetch();
        await oauth2
            .clientCredentials({ tokenUrl: env(urlVar), clientId: 'a' })
            .acquire({ ...CONTEXT, fetch });
        await rejectionOf(
            oauth2
                .clientCredentials({ issuer: env(urlVar), clientId: 'a' })
                .acquire({ ...CONTEXT, fetch }),
        );
        expect(WARNINGS).toHaveLength(2);
        expect(WARNINGS.join()).toContain('idp.example.test');
        expect(WARNINGS.join()).not.toContain('x=1');
    });
});
