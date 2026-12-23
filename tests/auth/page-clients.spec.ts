import { createServer } from 'node:http';
import { createApiTest } from '../../src/api/index.ts';
import { customToken, defineIdentities, staticToken } from '../../src/auth/index.ts';
import { BasePage, definePage } from '../../src/pom/index.ts';
import { USERS_API } from '../api/.generated/users/index.ts';

// A typed page's `api` and the `api` fixture are two routes to one API, so each test here checks
// that they send the same credentials, to the same place, under the same retry policy.

/** Every request, as `<server> <authorization>`, oldest first. */
const SEEN: string[] = [];
/** Authorization values that the servers refuse. */
const REVOKED = new Set<string>();

/** Starts a local users API and returns its origin. */
async function listen(name: string): Promise<string> {
    const server = createServer((incoming, outgoing) => {
        const authorization = incoming.headers.authorization ?? '';
        SEEN.push(`${name} ${authorization}`);
        outgoing.writeHead(REVOKED.has(authorization) ? 401 : 200, {
            'content-type': 'application/json',
        });
        outgoing.end(JSON.stringify({ id: 1, name: 'Ada' }));
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
    // The servers end with the worker.
    server.unref();
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('Server has no TCP port.');
    }
    return `http://127.0.0.1:${String(address.port)}`;
}

const GENERATED_ORIGIN = await listen('generated');
const OVERRIDE_ORIGIN = await listen('override');
const CHOSEN_ORIGIN = await listen('chosen');

/** The users API, with a supplier that shows whether it was given an identity. */
const API = {
    ...USERS_API,
    baseUrl: GENERATED_ORIGIN,
    auth: {
        ApiKeyAuth: () => 'key',
        BearerAuth: async ({ identity }) =>
            identity === undefined ? 'no-identity' : identity.token(),
    },
} satisfies typeof USERS_API;

/** The same operations as an API that no registry knows. */
const UNREGISTERED_API = { ...API, baseUrl: CHOSEN_ORIGIN, sdk: { ...API.sdk } };

let issued = 0;
const IDENTITIES = defineIdentities(
    {
        demo: { token: staticToken('demo') },
        other: { token: staticToken('other') },
        rotating: {
            token: customToken(async () => {
                issued += 1;
                return Promise.resolve({ accessToken: `rotating-${issued}`, tokenType: 'Bearer' });
            }),
        },
    },
    { defaultApiIdentity: 'demo' },
);

/** A page that names the API by slug. */
class SlugPage extends definePage({ path: 'about:blank', api: 'users' }) {}

/** A page that is given a definition. */
class DefinitionPage extends BasePage<{ api: typeof USERS_API }> {
    public readonly path = 'about:blank';
}

/** The call that every test makes. */
const PATCH = { path: { id: 1 }, body: { name: 'Ada' } };

const { test, expect } = createApiTest({ users: API }, { identities: IDENTITIES });

test.describe('typed page clients', () => {
    test.use({ apiBaseUrls: { users: OVERRIDE_ORIGIN } });

    test.beforeEach(() => {
        SEEN.length = 0;
        REVOKED.clear();
    });

    test('send the default identity, like api', async ({ api, web }) => {
        await api.users.patchUser(PATCH);
        await web.create(SlugPage).api.patchUser(PATCH);
        expect(SEEN).toEqual(['override Bearer demo', 'override Bearer demo']);
    });

    test('work for a page object created without the web fixture', async ({ page }) => {
        await new SlugPage(page).api.patchUser(PATCH);
        expect(SEEN).toEqual(['override Bearer demo']);
    });

    test('work for another page in the same browser context', async ({ context }) => {
        await new SlugPage(await context.newPage()).api.patchUser(PATCH);
        expect(SEEN).toEqual(['override Bearer demo']);
    });

    test('do not lend the identity to another browser context', async ({ browser }) => {
        const context = await browser.newContext();
        try {
            const page = await context.newPage();
            await new DefinitionPage(page, { api: API }).api.patchUser(PATCH);
            expect(SEEN).toEqual(['generated Bearer no-identity']);
        } finally {
            await context.close();
        }
    });

    test('give a registered definition the identity and base URL override', async ({ web }) => {
        await web.create(DefinitionPage, { api: API }).api.patchUser(PATCH);
        expect(SEEN).toEqual(['override Bearer demo']);
    });

    test('recognise a copy of a registered definition', async ({ web }) => {
        await web.create(DefinitionPage, { api: { ...API } }).api.patchUser(PATCH);
        expect(SEEN).toEqual(['override Bearer demo']);
    });

    test('keep a base URL that a definition chose for itself', async ({ web }) => {
        const api = { ...API, baseUrl: CHOSEN_ORIGIN };
        await web.create(DefinitionPage, { api }).api.patchUser(PATCH);
        expect(SEEN).toEqual(['chosen Bearer demo']);
    });

    test('do not lend the identity to an unregistered API', async ({ web }) => {
        await web.create(DefinitionPage, { api: UNREGISTERED_API }).api.patchUser(PATCH);
        expect(SEEN).toEqual(['chosen Bearer no-identity']);
    });

    test.describe('with another identity selected', () => {
        test.use({ identity: { api: 'other' } });

        test('send that identity', async ({ web }) => {
            await web.create(SlugPage).api.patchUser(PATCH);
            expect(SEEN).toEqual(['override Bearer other']);
        });
    });

    test.describe('with a token that can be renewed', () => {
        test.use({ identity: { api: 'rotating' } });

        test('renew a refused token, and share it with api', async ({ api, auth, web }) => {
            const refused = await auth.header();
            REVOKED.add(refused);
            await web.create(SlugPage).api.patchUser(PATCH);
            const renewed = await auth.header();
            expect(renewed).not.toBe(refused);

            await api.users.patchUser(PATCH);
            expect(SEEN).toEqual([
                `override ${refused}`,
                `override ${renewed}`,
                `override ${renewed}`,
            ]);
        });
    });
});
