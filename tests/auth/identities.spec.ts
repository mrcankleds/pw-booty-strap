import { createServer, type IncomingMessage } from 'node:http';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createApiTest, tokenFor } from '../../src/api/index.ts';
import { FakeOAuthServer } from '../../src/auth/testing/FakeOAuthServer.ts';
import { defineIdentities, oauth2, uiLogin } from '../../src/auth/index.ts';
import { expectedMode } from '../../src/lib/testing/expected-mode.ts';
import { definePage } from '../../src/pom/index.ts';
import { USERS_API } from '../api/.generated/users/index.ts';
import { temporaryFolder } from '../../src/lib/testing/temporary-folder.ts';

/** The tokens that the API server accepts. Removing one simulates a revoked token. */
const VALID = new Set<string>();
/** How many tokens each client id has been issued. */
const ISSUED = new Map<string, number>();
/** How many UI logins the login page has seen. */
let logins = 0;
/** The `Authorization` and `Cookie` headers of every API request, newest last. */
const SEEN: IncomingMessage['headers'][] = [];

const OAUTH = await FakeOAuthServer.start((request) => {
    const clientId = new URLSearchParams(request.body).get('client_id') ?? 'unknown';
    const count = (ISSUED.get(clientId) ?? 0) + 1;
    ISSUED.set(clientId, count);
    const token = `tok-${clientId}-${String(count)}`;
    VALID.add(token);
    return { json: { access_token: token, token_type: 'Bearer', expires_in: 3600 } };
});

const API = createServer((incoming, outgoing) => {
    SEEN.push(incoming.headers);
    const send = (status: number, body: unknown, cookie?: string): void => {
        outgoing.writeHead(status, {
            'content-type': 'application/json',
            ...(cookie === undefined ? {} : { 'set-cookie': cookie }),
        });
        outgoing.end(JSON.stringify(body));
    };
    const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/login' && incoming.method === 'GET') {
        outgoing.writeHead(200, { 'content-type': 'text/html' });
        outgoing.end('<form method="post" action="/login"><button>Sign in</button></form>');
    } else if (url.pathname === '/login') {
        logins += 1;
        outgoing.writeHead(303, {
            'set-cookie': `session=s${String(logins)}; Path=/; Max-Age=3600`,
            location: '/home',
        });
        outgoing.end();
    } else if (url.pathname === '/home') {
        outgoing.writeHead(200, { 'content-type': 'text/html' });
        outgoing.end(`<p id="who">${incoming.headers.cookie ?? 'anonymous'}</p>`);
    } else if (incoming.method === 'PATCH') {
        const token = (incoming.headers.authorization ?? '').replace(/^Bearer /u, '');
        if (!VALID.has(token)) {
            send(401, {});
            return;
        }
        send(200, { id: 1, name: token }, `last=${token}; Path=/`);
    } else {
        send(404, {});
    }
});
await new Promise<void>((resolve) => {
    API.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = API.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${String(ADDRESS.port)}`;
const DIRECTORY = await temporaryFolder('pb-auth-spec-');

/** A client-credentials provider for a client id of the fake provider. */
function grant(clientId: string): ReturnType<typeof oauth2.clientCredentials> {
    return oauth2.clientCredentials({
        tokenUrl: `${OAUTH.origin}/token`,
        clientId,
        clientSecret: 'secret',
        clientAuth: 'body',
    });
}

const IDENTITIES = defineIdentities(
    {
        admin: { token: grant('admin') },
        viewer: { token: grant('viewer') },
        webuser: {
            storageState: uiLogin(async ({ page, baseURL }) => {
                await page.goto(`${baseURL ?? ''}/login`);
                await page.getByRole('button', { name: 'Sign in' }).click();
                await page.waitForURL('**/home');
            }),
        },
        // Its token is named after the API. Nothing should need its login, which would fail.
        partner: {
            credentials: { users: grant('partner') },
            storageState: uiLogin(async () => {
                await Promise.reject(new Error('Nobody needs this login.'));
            }),
        },
        broken: {
            storageState: uiLogin(async () => {
                await Promise.reject(new Error('page.goto: The login page is gone.'));
            }),
        },
    },
    { directory: join(DIRECTORY, 'auth'), defaultApiIdentity: 'viewer' },
);

const { test, expect } = createApiTest(
    {
        users: {
            ...USERS_API,
            auth: {
                ApiKeyAuth: () => 'key',
                BearerAuth: async ({ identity }) => (await tokenFor(identity, 'users')) ?? 'lent',
            },
        },
    },
    { identities: IDENTITIES },
);

/** A page that calls the users API through its own `api`. */
class HomePage extends definePage({ path: '/home', api: 'users' }) {}

test.use({ baseURL: ORIGIN, apiBaseUrls: { users: ORIGIN } });

test.afterAll(async () => {
    await OAUTH.stop();
    API.close();
});

/** The call that every test makes. */
const PATCH = { path: { id: 1 }, body: { name: 'x' } };

/** Patches user 1 and returns the token that the server saw. */
async function patchedWith(api: {
    readonly users: {
        patchUser: (options: { path: { id: number }; body: { name: string } }) => Promise<{
            data: { name: string };
        }>;
    };
}): Promise<string> {
    return (await api.users.patchUser(PATCH)).data.name;
}

test.describe('identity switching', () => {
    test('the default identity is used, and apiAs switches', async ({ api, apiAs }) => {
        expect(await patchedWith(api)).toMatch(/^tok-viewer-/u);
        expect(await patchedWith(apiAs('admin'))).toMatch(/^tok-admin-/u);
    });

    test('apiAs never sends cookies set for another identity', async ({ api, apiAs }) => {
        await patchedWith(api);
        expect(SEEN.at(-1)?.cookie).toBeUndefined();
        await patchedWith(api);
        expect(SEEN.at(-1)?.cookie).toMatch(/^last=tok-viewer-/u);
        await patchedWith(apiAs('admin'));
        expect(SEEN.at(-1)?.cookie).toBeUndefined();
        await patchedWith(apiAs('admin'));
        expect(SEEN.at(-1)?.cookie).toMatch(/^last=tok-admin-/u);
        await patchedWith(apiAs('viewer'));
        expect(SEEN.at(-1)?.cookie).toMatch(/^last=tok-viewer-/u);
    });

    test.describe('as admin', () => {
        test.use({ identity: { api: 'admin' } });

        test('test.use selects the identity for api and auth', async ({ api, auth }) => {
            expect(await patchedWith(api)).toMatch(/^tok-admin-/u);
            expect(await auth.header()).toMatch(/^Bearer tok-admin-/u);
            expect(await auth.as('viewer').token()).toMatch(/^tok-viewer-/u);
        });

        test('a revoked token is renewed once after a 401', async ({ api, auth }) => {
            const before = await auth.token();
            VALID.delete(before);
            const issued = ISSUED.get('admin') ?? 0;
            const used = await patchedWith(api);
            expect(used).not.toBe(before);
            expect(ISSUED.get('admin')).toBe(issued + 1);
        });

        test('concurrent 401s for one revoked token renew it once', async ({ api, auth }) => {
            const before = await auth.token();
            VALID.delete(before);
            const issued = ISSUED.get('admin') ?? 0;
            const used = await Promise.all([patchedWith(api), patchedWith(api), patchedWith(api)]);
            expect(new Set(used).size).toBe(1);
            expect(used[0]).not.toBe(before);
            expect(ISSUED.get('admin')).toBe(issued + 1);
        });
    });
});

test.describe('storageState', () => {
    test.describe('an identity without a storageState provider', () => {
        test.use({
            identity: { ui: 'viewer' },
            storageState: {
                cookies: [
                    {
                        name: 'project',
                        value: 'kept',
                        domain: '127.0.0.1',
                        path: '/',
                        expires: -1,
                        httpOnly: false,
                        secure: false,
                        sameSite: 'Lax',
                    },
                ],
                origins: [],
            },
        });

        test('falls back to the configured storageState', async ({ page }) => {
            await page.goto('/home');
            await expect(page.locator('#who')).toHaveText('project=kept');
        });
    });

    test.describe('uiLogin', () => {
        test.use({ identity: { ui: 'webuser' } });

        test('logs in once and reuses the saved state', async ({ page }) => {
            await page.goto('/home');
            await expect(page.locator('#who')).toHaveText('session=s1');
            expect(logins).toBe(1);
            const folder = join(DIRECTORY, 'auth', 'state');
            const [name] = (await readdir(folder)).filter((entry) =>
                /^webuser\.[0-9a-f]{16}\.json$/u.test(entry),
            );
            const file = join(folder, name ?? 'missing');
            expect((await stat(file)).mode % 0o1000).toBe(expectedMode(0o600));
            expect(await readFile(file, 'utf8')).toContain('"session"');
        });

        test('a second test does not log in again', async ({ page }) => {
            await page.goto('/home');
            await expect(page.locator('#who')).toHaveText('session=s1');
            expect(logins).toBe(1);
        });

        test('apiAs never sends the cookies of the signed-in user', async ({ apiAs }) => {
            await patchedWith(apiAs('admin'));
            expect(SEEN.at(-1)?.cookie).toBeUndefined();
        });
    });
});

test.describe('one user in the browser and another for the API', () => {
    test.use({ identity: { api: 'admin', ui: 'webuser' } });

    test('api, pages and auth call as the API user; the browser is the UI user', async ({
        api,
        auth,
        page,
        web,
    }) => {
        const home = await web.open(HomePage);
        await expect(page.locator('#who')).toHaveText(/^session=/u);

        expect(auth.name).toBe('admin');
        expect(await patchedWith(api)).toMatch(/^tok-admin-/u);
        expect((await home.api.patchUser(PATCH)).data.name).toMatch(/^tok-admin-/u);
    });

    test('neither user gets the cookies of the other', async ({ api, page, web }) => {
        const home = web.create(HomePage);
        await patchedWith(api);
        expect(SEEN.at(-1)?.cookie).toBeUndefined();

        // Pages and `api` are the same user, so they share that user's cookies.
        await home.api.patchUser(PATCH);
        expect(SEEN.at(-1)?.cookie).toMatch(/^last=tok-admin-/u);

        await home.goto();
        await expect(page.locator('#who')).toHaveText(/^session=s\d+$/u);
    });

    test('apiAs gives the browser user no cookies either', async ({ apiAs }) => {
        await patchedWith(apiAs('viewer'));
        expect(SEEN.at(-1)?.cookie).toBeUndefined();
    });
});

test.describe('an API user who only has a saved login', () => {
    test.use({ identity: { api: 'webuser' } });

    test('calls the API with that login, and the browser stays signed out', async ({
        api,
        page,
    }) => {
        // This API wants a token, so it refuses the call; what matters is the cookie that it saw.
        await expect(patchedWith(api)).rejects.toMatchObject({ status: 401 });
        expect(SEEN.at(-1)?.cookie).toMatch(/^session=/u);

        await page.goto('/home');
        await expect(page.locator('#who')).toHaveText('anonymous');
    });
});

test.describe('apiAs with somebody who signs in through the browser', () => {
    test('sends their saved login, and nobody else has it', async ({ api, apiAs }) => {
        await expect(patchedWith(apiAs('webuser'))).rejects.toMatchObject({ status: 401 });
        expect(SEEN.at(-1)?.cookie).toMatch(/^session=/u);
        // `AUTH` would lend its own token to a call that runs as nobody. This one runs as somebody.
        expect(SEEN.at(-1)?.authorization).toBeUndefined();

        await patchedWith(api);
        expect(SEEN.at(-1)?.cookie ?? '').not.toMatch(/session=/u);
    });

    test('adds the time that signing in takes to that of the test', async ({ apiAs }) => {
        const { timeout } = test.info();
        await expect(patchedWith(apiAs('webuser'))).rejects.toMatchObject({ status: 401 });
        expect(test.info().timeout).toBeGreaterThanOrEqual(timeout);
        expect(test.info().timeout).toBeLessThan(timeout * 2);
    });

    test('signs nobody in who has a token, or who is never asked for', async ({ apiAs }) => {
        // The login of `partner` would fail.
        expect(await patchedWith(apiAs('partner'))).toMatch(/^tok-partner-/u);
        apiAs('broken');
    });

    test('says why a login failed', async ({ apiAs }) => {
        await expect(patchedWith(apiAs('broken'))).rejects.toThrow(/The login page is gone/u);
    });
});

test.describe('an API user with a token named after the API', () => {
    test.use({ identity: { api: 'partner' } });

    test('calls the API with it, without signing in to the browser', async ({ api }) => {
        expect(await patchedWith(api)).toMatch(/^tok-partner-/u);
    });

    test('has that token renewed after a 401', async ({ api, auth }) => {
        const before = await auth.token('users');
        VALID.delete(before);
        const issued = ISSUED.get('partner') ?? 0;

        expect(await patchedWith(api)).not.toBe(before);
        expect(ISSUED.get('partner')).toBe(issued + 1);
    });
});

test.describe('only the browser user is chosen', () => {
    test.use({ identity: { ui: 'webuser' } });

    test('the API keeps its default identity', async ({ api, page }) => {
        expect(await patchedWith(api)).toMatch(/^tok-viewer-/u);

        await page.goto('/home');
        await expect(page.locator('#who')).toHaveText(/^session=/u);
    });
});
