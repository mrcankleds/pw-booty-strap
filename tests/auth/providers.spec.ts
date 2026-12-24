import { constants, createHmac, generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { createApiTest } from '../../src/api/index.ts';
import {
    basicCredentials,
    defineIdentities,
    jwt,
    loginRequest,
    oauth2,
    signJwt,
    TokenEndpointError,
    type TJwtAlgorithm,
} from '../../src/auth/index.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

// The unit tests of these providers run on Bun. These run on Node, as a user's tests do, because
// the two have their own `node:crypto` and `fetch`.

/** A login that gives a token in its body and one in a cookie, and a token endpoint that refuses everybody. */
const SERVER = createServer((incoming, outgoing) => {
    if (incoming.url === '/login') {
        outgoing.writeHead(200, {
            'content-type': 'application/json',
            'set-cookie': ['theme=dark; Path=/', 'session=from-cookie; Path=/; HttpOnly'],
        });
        outgoing.end('{"data":{"token":"from-json"}}');
    } else {
        outgoing.writeHead(400, { 'content-type': 'application/json' });
        outgoing.end('{"error":"invalid_grant","error_description":"client-secret is wrong"}');
    }
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
SERVER.unref();
const ADDRESS = SERVER.address();
const PORT = typeof ADDRESS === 'object' ? ADDRESS?.port : undefined;
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;
const DIRECTORY = await mkdtemp(join(tmpdir(), 'pb-providers-'));

const LOGIN = { url: `${ORIGIN}/login`, body: { user: 'ada', password: 'dummy' } };

const { test, expect } = createApiTest(
    {},
    {
        identities: defineIdentities(
            {
                byJson: { token: loginRequest({ ...LOGIN, extract: { json: 'data.token' } }) },
                byCookie: { token: loginRequest({ ...LOGIN, extract: { cookie: 'session' } }) },
                basic: { token: basicCredentials({ username: 'ada', password: 'pä:ss' }) },
                signed: { token: jwt({ algorithm: 'HS256', key: 'shared', maxAge: 60_000 }) },
                refused: {
                    token: oauth2.clientCredentials({
                        tokenUrl: `${ORIGIN}/token`,
                        clientId: 'tests',
                        clientSecret: 'client-secret',
                    }),
                },
            },
            { directory: join(DIRECTORY, 'auth') },
        ),
    },
);

test.afterAll(async () => {
    await removeFolder(DIRECTORY);
});

test('loginRequest reads the token from the body or from a cookie', async ({ auth }) => {
    expect(await auth.as('byJson').header()).toBe('Bearer from-json');
    expect(await auth.as('byCookie').header()).toBe('Bearer from-cookie');
});

test('basicCredentials gives a header with the name and password in UTF-8', async ({ auth }) => {
    const encoded = Buffer.from('ada:pä:ss').toString('base64');
    expect(await auth.as('basic').header()).toBe(`Basic ${encoded}`);
});

test('a refused token request gives its status and code, not the secret', async ({ auth }) => {
    const error: unknown = await auth
        .as('refused')
        .token()
        .catch((reason: unknown) => reason);
    expect(error).toHaveProperty('cause', expect.any(TokenEndpointError));
    expect(error).toMatchObject({ cause: { status: 400, code: 'invalid_grant' } });
    expect(inspect(error)).not.toContain('client-secret');
});

test('jwt signs a token with a shared secret', async ({ auth }) => {
    const [header, payload, signature] = (await auth.as('signed').token()).split('.');
    const expected = createHmac('sha256', 'shared').update(`${header ?? ''}.${payload ?? ''}`);
    expect(signature).toBe(expected.digest('base64url'));
});

/** A key pair for each algorithm that has one, and how to check its signature. */
const KEY_PAIRS: readonly {
    readonly algorithm: TJwtAlgorithm;
    readonly keys: { readonly privateKey: KeyObject; readonly publicKey: KeyObject };
    readonly hash: string | null;
    readonly options?: object;
}[] = [
    {
        algorithm: 'RS256',
        keys: generateKeyPairSync('rsa', { modulusLength: 2048 }),
        hash: 'sha256',
    },
    {
        algorithm: 'PS256',
        keys: generateKeyPairSync('rsa', { modulusLength: 2048 }),
        hash: 'sha256',
        options: { padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 },
    },
    {
        algorithm: 'ES256',
        keys: generateKeyPairSync('ec', { namedCurve: 'prime256v1' }),
        hash: 'sha256',
        options: { dsaEncoding: 'ieee-p1363' },
    },
    { algorithm: 'EdDSA', keys: generateKeyPairSync('ed25519'), hash: null },
];

for (const { algorithm, keys, hash, options } of KEY_PAIRS) {
    test(`signJwt signs with a private key for ${algorithm}`, async () => {
        const key = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
        const token = await signJwt({ algorithm, key, maxAge: 60_000 });
        const [header = '', payload = '', signature = ''] = token.split('.');
        const isGenuine = verify(
            hash,
            Buffer.from(`${header}.${payload}`),
            { key: keys.publicKey, ...options },
            Buffer.from(signature, 'base64url'),
        );
        expect(isGenuine).toBe(true);
    });
}
