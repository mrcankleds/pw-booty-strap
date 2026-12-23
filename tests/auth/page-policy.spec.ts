import { createServer } from 'node:http';
import { createApiTest } from '../../src/api/index.ts';
import { BasePage } from '../../src/pom/index.ts';
import { USERS_API } from '../api/.generated/users/index.ts';

/** Authorization of every request, oldest first. */
const SEEN: string[] = [];

// Refuses everything, so a client that retries is seen to send a second request.
const SERVER = createServer((incoming, outgoing) => {
    SEEN.push(incoming.headers.authorization ?? '');
    outgoing.writeHead(401, { 'content-type': 'application/json' });
    outgoing.end('{"reason":"refused"}');
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}

/** The users API, with a credential that differs on renewal, as a retry needs. */
const API = {
    ...USERS_API,
    baseUrl: `http://127.0.0.1:${String(ADDRESS.port)}`,
    auth: {
        ApiKeyAuth: () => 'key',
        BearerAuth: ({ identity, forceRefresh }) =>
            `${identity?.name ?? 'no-identity'}${forceRefresh ? '-renewed' : ''}`,
    },
} satisfies typeof USERS_API;

/** The same operations as an API that no registry knows. */
const UNREGISTERED_API = { ...API, sdk: { ...API.sdk } };

/** A page that is given a definition. */
class UsersPage extends BasePage<{ api: typeof USERS_API }> {
    public readonly path = 'about:blank';
}

/** The call that every test makes. */
const PATCH = { path: { id: 1 }, body: { name: 'Ada' } };

// No identities, no retries and bodies in messages: all must hold for a page's client as for `api`.
const { test, expect } = createApiTest(
    { users: API },
    { retryOnUnauthorized: false, includeErrorBody: true },
);

/** The error of every call, whose message shows the body. */
const REFUSED = { status: 401, message: expect.stringContaining('refused') };

test.beforeEach(() => {
    SEEN.length = 0;
});

test.afterAll(() => {
    SERVER.close();
});

test('api sends no identity, does not retry and shows the body', async ({ api }) => {
    await expect(api.users.patchUser(PATCH)).rejects.toMatchObject(REFUSED);
    expect(SEEN).toEqual(['Bearer no-identity']);
});

for (const [title, api] of [
    ['a registered', API],
    ['an unregistered', UNREGISTERED_API],
] as const) {
    test(`a page's client for ${title} API does the same`, async ({ web }) => {
        const users = web.create(UsersPage, { api });
        await expect(users.api.patchUser(PATCH)).rejects.toMatchObject(REFUSED);
        expect(SEEN).toEqual(['Bearer no-identity']);
    });
}
