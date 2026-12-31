import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { ApiError } from '../../src/api/index.ts';
import { BasePage, definePage } from '../../src/pom/index.ts';
import { USERS_API } from './.generated/users/index.ts';
import { expect, test } from './.generated/index.ts';

process.env['USERS_API_KEY_AUTH'] = 'test-key';
process.env['USERS_BEARER_AUTH'] = 'test-token';

/** The users the server knows. User 99 is deliberately malformed. */
const USERS = new Map<number, unknown>([
    [1, { id: 1, name: 'Ada', email: 'ada@example.com' }],
    [99, { id: 'not-a-number', name: 'Broken' }],
]);
/** Headers of every request, newest last, for the credential checks. */
const SEEN: IncomingMessage['headers'][] = [];

/**
 * Sends a JSON response.
 *
 * @param outgoing - The response to write.
 * @param status - The HTTP status.
 * @param body - The value to serialise.
 */
function sendJson(outgoing: ServerResponse, status: number, body: unknown): void {
    outgoing.writeHead(status, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify(body));
}

/**
 * Creates a user from the request body, if the API key is right.
 *
 * @param incoming - The request.
 * @param outgoing - The response.
 */
function createUser(incoming: IncomingMessage, outgoing: ServerResponse): void {
    if (incoming.headers['x-api-key'] !== 'test-key') {
        sendJson(outgoing, 401, {});
        return;
    }
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const name =
            typeof parsed === 'object' && parsed !== null && 'name' in parsed
                ? String(parsed.name)
                : '';
        sendJson(outgoing, 201, { id: 2, name });
    });
}

/**
 * Patches a user, if the bearer token is right.
 *
 * @param incoming - The request.
 * @param outgoing - The response.
 * @param id - The user's id from the path.
 */
function patchUser(incoming: IncomingMessage, outgoing: ServerResponse, id: string): void {
    if (incoming.headers.authorization !== 'Bearer test-token') {
        sendJson(outgoing, 401, {});
        return;
    }
    sendJson(outgoing, 200, { id: Number(id), name: 'Patched' });
}

/**
 * Serves the one user with the given id, or a 404.
 *
 * @param outgoing - The response.
 * @param id - The user's id from the path.
 */
function getUser(outgoing: ServerResponse, id: string): void {
    sendJson(outgoing, USERS.has(Number(id)) ? 200 : 404, USERS.get(Number(id)) ?? {});
}

/**
 * Routes a request on `/users` or `/users/:id`.
 *
 * @param incoming - The request.
 * @param outgoing - The response.
 * @param pathname - The request path.
 */
function routeUsers(incoming: IncomingMessage, outgoing: ServerResponse, pathname: string): void {
    const id = /^\/users\/(\d+)$/u.exec(pathname)?.[1];
    const { method } = incoming;
    if (pathname === '/users' && method === 'GET') {
        sendJson(outgoing, 200, [...USERS.values()].slice(0, 1));
    } else if (pathname === '/users' && method === 'POST') {
        createUser(incoming, outgoing);
    } else if (id !== undefined && method === 'GET') {
        getUser(outgoing, id);
    } else if (id !== undefined && method === 'PATCH') {
        patchUser(incoming, outgoing, id);
    } else {
        sendJson(outgoing, 404, {});
    }
}

const SERVER = createServer((incoming, outgoing) => {
    SEEN.push(incoming.headers);
    const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/') {
        outgoing.writeHead(200, { 'content-type': 'text/html' });
        outgoing.end('<h1>Users</h1>');
        return;
    }
    routeUsers(incoming, outgoing, url.pathname);
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${String(ADDRESS.port)}`;

test.use({ baseURL: ORIGIN, apiBaseUrls: { users: ORIGIN } });

/** A page that talks to the users API through the typed client. */
class UsersPage extends BasePage<{ api: 'users' }> {
    public readonly path = '/';

    public async firstName(): Promise<string> {
        const { data } = await this.api.listUsers();
        return data[0]?.name ?? '';
    }
}

test.describe('typed calls through the api fixture', () => {
    test('a call is typed, authenticated and validated', async ({ api }) => {
        const created = await api.users.createUser({ body: { name: 'Grace' } });
        expect(created.data).toEqual({ id: 2, name: 'Grace' });
        expect(created.response.status).toBe(201);
        expect(SEEN.at(-1)?.['x-api-key']).toBe('test-key');

        const patched = await api.users.patchUser({ path: { id: 1 }, body: { name: 'x' } });
        expect(patched.data.name).toBe('Patched');
        expect(SEEN.at(-1)?.authorization).toBe('Bearer test-token');
    });

    test('an operation without security sends no credentials', async ({ api }) => {
        const { data } = await api.users.getUserById({ path: { id: 1 } });
        expect(data.name).toBe('Ada');
        expect(SEEN.at(-1)?.['x-api-key']).toBeUndefined();
        expect(SEEN.at(-1)?.authorization).toBeUndefined();
    });

    test('a malformed server response is rejected by Zod', async ({ api }) => {
        await expect(api.users.getUserById({ path: { id: 99 } })).rejects.toThrow(
            /expected number|invalid/iu,
        );
    });

    test('an error status rejects', async ({ api }) => {
        const failure = await api.users.getUserById({ path: { id: 7 } }).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(ApiError);
        expect(failure).toMatchObject({
            status: 404,
            operationId: 'getUserById',
            message: 'getUserById failed with 404: GET /users/{id}',
        });
    });
});

test.describe('an endpoint method', () => {
    test('withResponse gives the checked data and the response', async ({ api }) => {
        const users = api.users.endpoint('/users');
        const { data, response } = await users.post.withResponse({ name: 'Grace' });
        expect(data).toEqual({ id: 2, name: 'Grace' });
        expect(response.status).toBe(201);
        await expect(users.get.withResponse(99)).rejects.toThrow(/expected number|invalid/iu);
        await expect(users.get.withResponse(7)).rejects.toBeInstanceOf(ApiError);
    });

    test('raw sends any input and accepts any answer', async ({ api }) => {
        const users = api.users.endpoint('/users');
        const created = await users.post.raw({ nme: 1 });
        expect(created).toMatchObject({ status: 201, body: { id: 2, name: '' } });
        expect(created.headers.get('content-type')).toBe('application/json');
        expect(SEEN.at(-1)?.['x-api-key']).toBe('test-key');
        expect(await users.get.raw(99)).toMatchObject({
            status: 200,
            body: { id: 'not-a-number' },
        });
        expect(await users.get.raw('nobody', { query: { any: 'thing' } })).toMatchObject({
            status: 404,
            body: {},
        });
    });

    test('raw refuses to leave the path of its operation', async ({ api }) => {
        const before = SEEN.length;
        await expect(api.users.endpoint('/users').get.raw('..')).rejects.toThrow(
            'GET /users/{id} needs a value for "id"',
        );
        expect(SEEN).toHaveLength(before);
    });

    test('the path of an item opens the methods of an item', async ({ api }) => {
        const user = api.users.endpoint('/users/{id}');
        expect(Object.keys(user).sort()).toEqual(['get', 'patch']);
        expect((await user.get(1)).name).toBe('Ada');
    });

    test.describe('as nobody', () => {
        test.use({
            extraHTTPHeaders: { 'x-extra': 'secret' },
            httpCredentials: { username: 'ada', password: 'secret', send: 'always' },
        });

        test('raw sends no credentials, cookies or extra headers', async ({ page, web }) => {
            await page.context().addCookies([{ name: 'session', value: 'secret', url: ORIGIN }]);
            class Users extends definePage({ path: '/', api: 'users', endpoint: '/users' }) {}
            const { api } = await web.open(Users);
            const known = await api.post.raw({ name: 'Grace' });
            expect(known.status).toBe(201);
            expect(SEEN.at(-1)).toMatchObject({ cookie: 'session=secret', 'x-extra': 'secret' });

            const { status, body } = await api.post.raw({ name: 'Grace' }, { anonymous: true });
            expect({ status, body }).toEqual({ status: 401, body: {} });
            for (const name of ['x-api-key', 'authorization', 'cookie', 'x-extra']) {
                expect(SEEN.at(-1)).not.toHaveProperty(name);
            }
        });
    });
});

test.describe('typed calls through a page', () => {
    test("{ api: slug } resolves through the generated test's web fixture", async ({ web }) => {
        const users = await web.open(UsersPage, { api: 'users' });
        expect(await users.firstName()).toBe('Ada');
    });

    test('definePage({ api: slug }) states the API once, with no constructor options', async ({
        web,
    }) => {
        class DefinedUsersPage extends definePage({ path: '/', api: 'users' }) {}
        const users = await web.open(DefinedUsersPage);
        const { data } = await users.api.getUserById({ path: { id: 1 } });
        expect(data.name).toBe('Ada');
    });

    test('{ api: definition } works without the registry', async ({ page }) => {
        const users = new (class extends BasePage<{ api: typeof USERS_API }> {
            public readonly path = '/';
        })(page, { api: { ...USERS_API, baseUrl: ORIGIN } });
        const { data } = await users.api.getUserById({ path: { id: 1 } });
        expect(data.name).toBe('Ada');
    });

    test('mockOperation serves a schema-checked body and rejects a bad one', async ({ web }) => {
        const users = await web.open(UsersPage, { api: 'users' });
        await users.util.network.mock.operation('users', 'getUserById', { id: 1, name: 'Mocked' });
        const name = await users.page.evaluate(async (origin) => {
            const response = await fetch(`${origin}/users/1`);
            const body: unknown = await response.json();
            return typeof body === 'object' && body !== null && 'name' in body ? body.name : null;
        }, ORIGIN);
        expect(name).toBe('Mocked');
        await expect(
            // @ts-expect-error -- the id must be a number
            users.util.network.mock.operation('users', 'getUserById', { id: '1', name: 'x' }),
        ).rejects.toThrow(/does not match its response schema/u);
    });

    test('mockOperation makes the fields that are left out, and returns the body', async ({
        web,
    }) => {
        const users = await web.open(UsersPage, { api: 'users' });
        const list = await users.util.network.mock.operation('users', 'listUsers', [
            {},
            { name: 'Grace' },
        ]);
        expect(list).toMatchObject([{ id: 1 }, { id: 2, name: 'Grace' }]);
        const served = await users.page.evaluate(async (origin): Promise<unknown> => {
            const response = await fetch(`${origin}/users`);
            return response.json();
        }, ORIGIN);
        expect(served).toEqual(list);
    });
});
