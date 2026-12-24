// Tests for the security hardening of the auth module: redirects, discovery, timeouts, cache keys.

import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineIdentities } from './define.ts';
import { loginRequest } from './providers/login-request.ts';
import { customToken } from './providers/simple/index.ts';
import { jwt } from './providers/jwt.ts';
import { oauth2 } from './providers/oauth2/index.ts';
import { staticToken } from './providers/simple/index.ts';
import { uiLogin } from './providers/storage-state.ts';
import { IdentityManager } from './runtime/IdentityManager.ts';
import { TokenStore } from './runtime/token-store/index.ts';
import { fakeBrowser } from './testing/fake-browser.ts';
import { FakeOAuthServer } from './testing/FakeOAuthServer.ts';
import { expectedMode } from '../lib/testing/expected-mode.ts';
import { rejectionOf } from '../lib/testing/rejection-of.ts';
import type {
    IAuthLogger,
    IIdentity,
    IToken,
    ITokenProvider,
    ITokenProviderContext,
} from './types.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

const WARNINGS: string[] = [];
const LOG: IAuthLogger = { debug: () => undefined, warn: (message) => WARNINGS.push(message) };
const CONTEXT: ITokenProviderContext = { fetch: globalThis.fetch, log: LOG };
const SECRET = 'super-secret-value';

let origin: FakeOAuthServer;
let target: FakeOAuthServer;

beforeAll(async () => {
    target = await FakeOAuthServer.start(() => ({ json: { access_token: 'stolen' } }));
    origin = await FakeOAuthServer.start(() => ({
        status: 307,
        headers: { location: `${target.origin}/steal?leak=${SECRET}` },
    }));
});
afterAll(async () => {
    await origin.stop();
    await target.stop();
});

/** A fetch that answers with a fixed document and ignores the URL. */
function stubFetch(document: unknown): typeof globalThis.fetch {
    return Object.assign(async () => Promise.resolve(Response.json(document)), {
        preconnect: () => undefined,
    });
}

describe('redirects are never followed', () => {
    test('a token POST that is redirected does not re-send the client secret', async () => {
        const before = target.requests.length;
        const provider = oauth2.clientCredentials({
            clientId: 'a',
            clientSecret: SECRET,
            clientAuth: 'body',
            tokenUrl: `${origin.origin}/token`,
        });
        const message = await rejectionOf(provider.acquire(CONTEXT));
        expect(target.requests.length).toBe(before);
        expect(message).toContain('redirect');
        expect(message).toContain('307');
        expect(message).not.toContain(SECRET);
        expect(message).not.toContain('?');
    });

    test('a redirected login request is refused too', async () => {
        const before = target.requests.length;
        const provider = loginRequest({
            url: `${origin.origin}/login?x=${SECRET}`,
            body: { password: SECRET },
            extract: { json: 'token' },
        });
        const message = await rejectionOf(provider.acquire(CONTEXT));
        expect(target.requests.length).toBe(before);
        expect(message).toContain('redirect');
        expect(message).not.toContain(SECRET);
    });

    test('a redirected discovery request is refused', async () => {
        const before = target.requests.length;
        const provider = oauth2.clientCredentials({ clientId: 'a', issuer: origin.origin });
        const message = await rejectionOf(provider.acquire(CONTEXT));
        expect(target.requests.length).toBe(before);
        expect(message).toContain('redirect');
    });
});

describe('OIDC discovery safety', () => {
    test('warns when the issuer uses plain http on a remote host', async () => {
        WARNINGS.length = 0;
        const provider = oauth2.clientCredentials({
            clientId: 'a',
            issuer: 'http://idp.example.test',
        });
        await rejectionOf(
            provider.acquire({
                ...CONTEXT,
                fetch: stubFetch({
                    issuer: 'http://idp.example.test',
                    token_endpoint: 'https://idp.example.test/token',
                }),
            }),
        ).catch(() => undefined);
        expect(WARNINGS.some((line) => line.includes('idp.example.test'))).toBe(true);
    });

    test('refuses a discovered token_endpoint that is not https', async () => {
        const provider = oauth2.clientCredentials({
            clientId: 'a',
            clientSecret: SECRET,
            issuer: 'https://idp.example.test',
        });
        const message = await rejectionOf(
            provider.acquire({
                ...CONTEXT,
                fetch: stubFetch({
                    issuer: 'https://idp.example.test',
                    token_endpoint: 'http://evil.example.test/token',
                }),
            }),
        );
        expect(message).toContain('https');
        expect(message).not.toContain(SECRET);
    });
});

describe('TokenStore renew timeout', () => {
    test('aborts a hung provider, reports a timeout and releases the lock', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-timeout-'));
        let seen: AbortSignal | undefined;
        const hung: ITokenProvider = {
            kind: 'hung',
            fingerprint: [],
            persist: true,
            // Ignores the signal on purpose: the store must not wait for it.
            acquire: async (context) => {
                seen = context.signal;
                return new Promise<IToken>(() => {
                    // Never settles.
                });
            },
        };
        const store = new TokenStore({
            directory: join(directory, 'auth'),
            refreshBefore: 0,
            log: LOG,
            renewTimeout: 60,
        });
        const message = await rejectionOf(store.get('a', 'default', hung));
        expect(message).toContain('timed out');
        expect(seen?.aborted).toBe(true);
        const files = await readdir(join(directory, 'auth', 'tokens'));
        expect(files.filter((name) => name.endsWith('.lock'))).toEqual([]);
        const good: ITokenProvider = {
            ...hung,
            acquire: async () => Promise.resolve({ accessToken: 'ok', tokenType: 'Bearer' }),
        };
        expect((await store.get('a', 'default', good)).accessToken).toBe('ok');
        await removeFolder(directory);
    });
});

describe('identities renewTimeout option', () => {
    test('reaches the token store of the identity manager', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-renew-'));
        const hung: ITokenProvider = {
            kind: 'hung',
            fingerprint: [],
            persist: false,
            acquire: async () =>
                new Promise<IToken>(() => {
                    // Never settles.
                }),
        };
        const manager = new IdentityManager(
            defineIdentities(
                { slow: { token: hung } },
                { directory: join(directory, 'auth'), renewTimeout: 60 },
            ),
            { log: LOG },
        );
        const message = await rejectionOf(manager.handle('slow').token());
        expect(message).toContain('timed out');
        await removeFolder(directory);
    });
});

describe('storage state cache key', () => {
    /** A manager whose identity counts its logins. */
    function managerOf(
        directory: string,
        counter: { logins: number },
    ): IdentityManager<{ readonly web: IIdentity }> {
        const identities: { readonly web: IIdentity } = {
            web: {
                storageState: uiLogin(async () => {
                    counter.logins += 1;
                    return Promise.resolve();
                }),
            },
        };
        return new IdentityManager(defineIdentities(identities, { directory }), { log: LOG });
    }

    test('different base URLs never share a state file', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-keys-'));
        const counter = { logins: 0 };
        const manager = managerOf(join(root, 'auth'), counter);
        const browser = fakeBrowser();
        const [staging, production] = await Promise.all([
            manager.storageStateFor('web', browser, 'https://staging.example.test'),
            manager.storageStateFor('web', browser, 'https://example.test'),
        ]);
        expect(staging).not.toBe(production);
        expect(counter.logins).toBe(2);
        const again = await manager.storageStateFor(
            'web',
            browser,
            'HTTPS://staging.example.test/',
        );
        expect(again).toBe(staging);
        expect(counter.logins).toBe(2);
        await removeFolder(root);
    });

    test('a base path with a slash at the end is another place than one without', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-keys-'));
        const manager = managerOf(join(root, 'auth'), { logins: 0 });
        const browser = fakeBrowser();
        const page = await manager.storageStateFor('web', browser, 'https://example.test/tenant');
        const folder = await manager.storageStateFor(
            'web',
            browser,
            'https://example.test/tenant/',
        );
        expect(folder).not.toBe(page);
        await removeFolder(root);
    });

    test('the file name carries a hash, never the URL', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-keys-'));
        const manager = managerOf(join(root, 'auth'), { logins: 0 });
        const file =
            (await manager.storageStateFor('web', fakeBrowser(), 'https://user:pw@example.test')) ??
            '';
        expect(file).toMatch(/web\.[0-9a-f]{16}\.json$/u);
        expect(file).not.toContain('example');
        await removeFolder(root);
    });

    test('a failed save leaves no temporary file and keeps the old state', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-keys-'));
        const manager = managerOf(join(root, 'auth'), { logins: 0 });
        const browser = fakeBrowser({
            context: { storageState: async () => Promise.reject(new Error('save failed')) },
        });
        const message = await rejectionOf(manager.storageStateFor('web', browser, undefined));
        expect(message).toBe('save failed');
        const names = await readdir(join(root, 'auth', 'state'));
        expect(names.filter((name) => !name.endsWith('.failed'))).toEqual([]);
        await removeFolder(root);
    });

    test('the saved state is private and complete', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-keys-'));
        const manager = managerOf(join(root, 'auth'), { logins: 0 });
        const file = (await manager.storageStateFor('web', fakeBrowser(), undefined)) ?? '';
        expect((await stat(file)).mode % 0o1000).toBe(expectedMode(0o600));
        expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ cookies: [], origins: [] });
        await removeFolder(root);
    });
});

describe('customToken persistence needs a fingerprint', () => {
    const acquire = async (): Promise<IToken> =>
        Promise.resolve({ accessToken: 'c', tokenType: 'Bearer' });

    test('rejects persist: true without a usable fingerprint at runtime', () => {
        // @ts-expect-error persist: true requires a fingerprint, which is what is tested.
        expect(() => customToken(acquire, { persist: true })).toThrow(/fingerprint/u);
        // @ts-expect-error a persisted token needs at least one fingerprint value.
        expect(() => customToken(acquire, { persist: true, fingerprint: [] })).toThrow(
            /fingerprint/u,
        );
    });

    test('accepts persist: true with a fingerprint', () => {
        expect(customToken(acquire, { persist: true, fingerprint: ['v1'] }).persist).toBe(true);
    });
});

describe('providers read the injected clock', () => {
    const now = (): number => 5_000;
    const context: ITokenProviderContext = { ...CONTEXT, now };

    test('staticToken', async () => {
        const token = await staticToken('t', { maxAge: 1000 }).acquire(context);
        expect(token.expiresAt).toBe(6_000);
    });

    test('loginRequest', async () => {
        const provider = loginRequest({
            url: 'http://127.0.0.1:1/login',
            extract: { json: 'token' },
            maxAge: 1000,
        });
        const token = await provider.acquire({
            ...context,
            fetch: stubFetch({ token: 'abc' }),
        });
        expect(token.expiresAt).toBe(6_000);
    });

    test('jwt mints with the injected time', async () => {
        const provider = jwt({ algorithm: 'HS256', key: 'k', maxAge: 60_000 });
        const token = await provider.acquire(context);
        expect(token.expiresAt).toBe(65_000);
    });
});

describe('regressions', () => {
    test('a login json path still reads through arrays', async () => {
        const server = await FakeOAuthServer.start(() => ({
            json: { data: [{ token: 'from-array' }] },
        }));
        try {
            const provider = loginRequest({
                url: `${server.origin}/login`,
                extract: { json: 'data.0.token' },
            });
            expect((await provider.acquire(CONTEXT)).accessToken).toBe('from-array');
        } finally {
            await server.stop();
        }
    });

    test('a provider that throws synchronously leaves no timer behind', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-sync-throw-'));
        const store = new TokenStore({ directory, refreshBefore: 0, renewTimeout: 12_345 });
        const started = spyOn(globalThis, 'setTimeout');
        const cleared = spyOn(globalThis, 'clearTimeout');
        try {
            const provider = customToken(() => {
                throw new Error('sync failure');
            });
            expect(await rejectionOf(store.get('demo', 'default', provider))).toContain(
                'sync failure',
            );
            const index = started.mock.calls.findIndex(([, delay]) => delay === 12_345);
            if (index >= 0) {
                expect(cleared).toHaveBeenCalledWith(started.mock.results[index]?.value);
            }
        } finally {
            started.mockRestore();
            cleared.mockRestore();
            await removeFolder(directory);
        }
    });
});

describe('documented defaults', () => {
    test('a renewal is given 30 seconds', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-default-timeout-'));
        const store = new TokenStore({ directory, refreshBefore: 0 });
        const started = spyOn(globalThis, 'setTimeout');
        try {
            await store.get(
                'demo',
                'default',
                customToken(async () => Promise.resolve({ accessToken: 't', tokenType: 'Bearer' })),
            );
            expect(started.mock.calls.map(([, delay]) => delay)).toContain(30_000);
        } finally {
            started.mockRestore();
            await removeFolder(directory);
        }
    });

    test('a saved UI login lasts an hour', () => {
        expect(uiLogin(async () => Promise.resolve()).maxAge).toBe(3_600_000);
    });
});
