import { afterEach, describe, expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { inspect } from 'node:util';
import { FakeOAuthServer, type IFakeRequest } from '../../testing/FakeOAuthServer.ts';
import { loginRequest } from '../login-request.ts';
import { TokenEndpointError } from './TokenEndpointError.ts';
import * as oauth2 from './oauth2.ts';
import type { ITokenProvider, ITokenProviderContext } from '../../types.ts';

const SECRET = 'dummy-echoed-secret';
const CONTEXT: ITokenProviderContext = {
    fetch: globalThis.fetch,
    log: { debug: () => undefined, warn: () => undefined },
};

let server: FakeOAuthServer | undefined;
afterEach(async () => {
    await server?.stop();
    server = undefined;
});

/** Returns what a promise rejected with. */
async function failureOf(work: Promise<unknown>): Promise<unknown> {
    return work.then(
        () => {
            throw new Error('Expected a rejection.');
        },
        (error: unknown) => error,
    );
}

/** Everything that a reporter or logger could print from an error, including nested causes. */
function printed(error: unknown): string {
    const own = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : '';
    return `${own}\n${inspect(error, { depth: Infinity, showHidden: true })}`;
}

/** A way of submitting a secret, and the form field or header that carries it. */
interface IEchoCase {
    readonly name: string;
    readonly provider: (tokenUrl: string) => ITokenProvider;
    readonly submitted: (request: IFakeRequest) => string;
}

/** Reads a field of the submitted form. */
const field =
    (name: string) =>
    (request: IFakeRequest): string =>
        new URLSearchParams(request.body).get(name) ?? '';

const CASES: readonly IEchoCase[] = [
    {
        name: 'client secret in the body',
        provider: (tokenUrl) =>
            oauth2.clientCredentials({
                tokenUrl,
                clientId: 'c',
                clientAuth: 'body',
                clientSecret: SECRET,
            }),
        submitted: field('client_secret'),
    },
    {
        name: 'Basic client credentials',
        provider: (tokenUrl) =>
            oauth2.clientCredentials({ tokenUrl, clientId: 'c', clientSecret: SECRET }),
        submitted: (request) => request.headers.authorization ?? '',
    },
    {
        name: 'password',
        provider: (tokenUrl) =>
            oauth2.password({ tokenUrl, clientId: 'c', username: 'u', password: SECRET }),
        submitted: field('password'),
    },
    {
        name: 'refresh token',
        provider: (tokenUrl) =>
            oauth2.refreshToken({ tokenUrl, clientId: 'c', refreshToken: SECRET }),
        submitted: field('refresh_token'),
    },
    {
        name: 'assertion',
        provider: (tokenUrl) => oauth2.jwtBearer({ tokenUrl, clientId: 'c', assertion: SECRET }),
        submitted: field('assertion'),
    },
    {
        name: 'client assertion',
        provider: (tokenUrl) =>
            oauth2.clientCredentials({
                tokenUrl,
                clientId: 'c',
                clientAuth: 'private_key_jwt',
                privateKeyAlgorithm: 'ES256',
                privateKey: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
                    type: 'pkcs8',
                    format: 'pem',
                }),
            }),
        submitted: field('client_assertion'),
    },
];

describe('echoed secrets in token errors', () => {
    for (const { name, provider, submitted } of CASES) {
        for (const echoedIn of ['error', 'error_description'] as const) {
            test(`${name}, echoed in ${echoedIn}`, async () => {
                let sent = '';
                server = await FakeOAuthServer.start((request) => {
                    sent = submitted(request);
                    return {
                        status: 400,
                        json: { error: 'invalid_client', [echoedIn]: `Rejected ${sent}` },
                    };
                });
                const error = await failureOf(provider(`${server.origin}/token`).acquire(CONTEXT));
                expect(error).toBeInstanceOf(TokenEndpointError);
                expect(sent).not.toBe('');
                expect(printed(error)).not.toContain(sent);
                expect(JSON.stringify(error)).not.toContain(sent);
            });
        }
    }

    test('a code that is exactly the secret is dropped', () => {
        const error = new TokenEndpointError(400, SECRET);
        expect(error.code).toBeUndefined();
        expect(error.message).toBe('Token request failed with status 400.');
    });

    test('a recognised code is kept', () => {
        expect(new TokenEndpointError(400, 'invalid_grant').message).toBe(
            'Token request failed with status 400 (invalid_grant).',
        );
    });
});

/** A fetch that always rejects, as a platform fetch does when it gets no response. */
function failingFetch(error: Error): typeof globalThis.fetch {
    return Object.assign(async () => Promise.reject(error), { preconnect: () => undefined });
}

describe('token requests that get no response', () => {
    const tokenUrl = `https://idp.example.test/token?api_key=${SECRET}`;
    const providers = {
        oauth2: oauth2.clientCredentials({ clientId: 'c', tokenUrl }),
        loginRequest: loginRequest({ url: tokenUrl, extract: { json: 'token' } }),
    };

    for (const [name, provider] of Object.entries(providers)) {
        test(`${name} does not quote the URL, message or cause`, async () => {
            const cause = Object.assign(new Error(`connect ${SECRET}`), { code: 'ECONNREFUSED' });
            const fetch = failingFetch(new TypeError(`Failed for ${tokenUrl}`, { cause }));
            const error = await failureOf(provider.acquire({ ...CONTEXT, fetch }));
            expect(printed(error)).not.toContain(SECRET);
            expect(printed(error)).toContain('idp.example.test');
            expect(printed(error)).toContain('ECONNREFUSED');
        });

        test(`${name} copies no unknown error code`, async () => {
            const fetch = failingFetch(Object.assign(new Error('failed'), { code: SECRET }));
            const error = await failureOf(provider.acquire({ ...CONTEXT, fetch }));
            expect(printed(error)).not.toContain(SECRET);
        });

        test(`${name} rethrows an abort`, async () => {
            const abort = new DOMException('The operation was aborted.', 'AbortError');
            const fetch = failingFetch(abort);
            expect(await failureOf(provider.acquire({ ...CONTEXT, fetch }))).toBe(abort);
        });
    }

    test('an invalid header value is not quoted', async () => {
        const provider = loginRequest({
            url: 'https://idp.example.test/login',
            headers: { authorization: `Bearer ${SECRET}\nsecond-line` },
            extract: { json: 'token' },
        });
        expect(printed(await failureOf(provider.acquire(CONTEXT)))).not.toContain(SECRET);
    });

    test('an invalid URL is not quoted', async () => {
        const provider = oauth2.clientCredentials({
            clientId: 'c',
            tokenUrl: `not a url ${SECRET}`,
        });
        expect(printed(await failureOf(provider.acquire(CONTEXT)))).not.toContain(SECRET);
    });
});
