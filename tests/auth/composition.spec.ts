import { createServer } from 'node:http';
import { createApiTest } from '../../src/api/index.ts';
import { defineIdentities, staticToken } from '../../src/auth/index.ts';
import { BasePage } from '../../src/pom/index.ts';
import { USERS_API } from '../api/.generated/users/index.ts';

/** The token that the local server accepts. */
const TOKEN = 'demo-token';

/** The token that the local server last saw on a request, or `undefined`. */
let lastAuthorization: string | undefined;

const SERVER = createServer((incoming, outgoing) => {
    lastAuthorization = incoming.headers.authorization;
    if (incoming.url === '/home') {
        outgoing.writeHead(200, { 'content-type': 'text/html' });
        outgoing.end('<h1>Home</h1>');
        return;
    }
    const allowed = incoming.headers.authorization === `Bearer ${TOKEN}`;
    outgoing.writeHead(allowed || incoming.url === '/status' ? 200 : 401, {
        'content-type': 'application/json',
    });
    outgoing.end(JSON.stringify(allowed ? { id: 1, name: 'Ada' } : { ok: true }));
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${String(ADDRESS.port)}`;

/** A page object for the local server's home page. */
class HomePage extends BasePage {
    public readonly path = '/home';

    /** Reads the heading. */
    public async heading(): Promise<string> {
        return (await this.page.getByRole('heading').textContent()) ?? '';
    }
}

// `createApiTest` returns the pom `test` (web, http) extended with api, apiAs and the identity
// fixtures (auth, identity), so one test object serves all of them.
const { test, expect } = createApiTest(
    {
        users: {
            ...USERS_API,
            auth: {
                ApiKeyAuth: () => 'key',
                BearerAuth: async ({ identity }) => (await identity?.token()) ?? '',
            },
        },
    },
    {
        identities: defineIdentities(
            { demo: { token: staticToken(TOKEN) } },
            { defaultApiIdentity: 'demo' },
        ),
    },
);

test.use({ baseURL: ORIGIN, apiUrl: ORIGIN, apiBaseUrls: { users: ORIGIN } });

test.afterAll(() => {
    SERVER.close();
});

test('web, http, api, apiAs and auth share one test', async ({ web, http, api, apiAs, auth }) => {
    const home = await web.open(HomePage);
    expect(await home.heading()).toBe('Home');

    const status = await http.get('/status');
    expect(status.ok()).toBe(true);

    expect(await auth.header()).toBe(`Bearer ${TOKEN}`);

    const patched = await api.users.patchUser({ path: { id: 1 }, body: { name: 'x' } });
    expect(patched.data.name).toBe('Ada');
    expect(lastAuthorization).toBe(`Bearer ${TOKEN}`);

    const again = await apiAs('demo').users.patchUser({ path: { id: 1 }, body: { name: 'x' } });
    expect(again.data.name).toBe('Ada');
});
