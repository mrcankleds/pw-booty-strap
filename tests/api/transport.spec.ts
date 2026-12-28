import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { inspect } from 'node:util';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { createPlaywrightFetch } from '../../src/api/client/fetch/index.ts';
import { ApiValidationError, createApiClient } from '../../src/api/client/index.ts';
import { USERS_API } from './.generated/users/index.ts';

// These run under Playwright Test and Node on purpose. Playwright Test adds the `use` options to
// every request context that is created, and Node's errors quote the values that they reject.

/** A dummy secret with characters that each encoding writes differently. */
const SECRET = 'dummy secret/+?=~';
/** A dummy secret that is valid in a header, a cookie and a URL as it is. */
const AMBIENT = 'ambient-dummy-secret';

/** One request that a server received. */
interface ISeen {
    readonly server: string;
    readonly path: string;
    readonly headers: IncomingMessage['headers'];
}

const SEEN: ISeen[] = [];
/** How each `<server><path>` answers. Anything else answers 200. */
const ROUTES = new Map<string, (outgoing: ServerResponse, incoming: IncomingMessage) => void>();

/** Starts a server that records every request. */
async function listen(name: string): Promise<string> {
    const server = createServer((incoming, outgoing) => {
        const path = (incoming.url ?? '').split('?')[0] ?? '';
        SEEN.push({ server: name, path, headers: incoming.headers });
        const route = ROUTES.get(`${name}${path}`);
        if (route === undefined) {
            outgoing.end('ok');
        } else {
            route(outgoing, incoming);
        }
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
    server.unref();
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('Server has no TCP port.');
    }
    return `http://127.0.0.1:${String(address.port)}`;
}

const API = await listen('api');
const AWAY = await listen('away');
const THIRD = await listen('third');

/** A route that redirects. */
const redirect =
    (location: string, status = 302) =>
    (outgoing: ServerResponse): void => {
        outgoing.writeHead(status, { location });
        outgoing.end();
    };

/** A route that closes the connection without answering. */
const hangUp = (_outgoing: ServerResponse, incoming: IncomingMessage): void => {
    incoming.socket.destroy();
};

/** A fetch for an API with no credentials of its own. */
function fetchFor(request: APIRequestContext): ReturnType<typeof createPlaywrightFetch> {
    return createPlaywrightFetch(request, {
        auth: {},
        baseUrl: API,
        securitySchemes: { Key: { type: 'apiKey', in: 'query', name: 'api_key' } },
        operations: { reset: { method: 'GET', path: '/reset/{token}', security: [] } },
    });
}

/** Returns what a promise rejected with. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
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
    return `${own}\n${inspect(error, { depth: Infinity, showHidden: true, getters: true })}`;
}

test.use({
    extraHTTPHeaders: { authorization: `Bearer ${AMBIENT}`, 'x-tenant-secret': AMBIENT },
    httpCredentials: { username: 'user', password: AMBIENT },
    storageState: {
        cookies: [
            {
                name: 'session',
                value: AMBIENT,
                domain: '127.0.0.1',
                path: '/',
                expires: -1,
                httpOnly: true,
                secure: false,
                sameSite: 'Lax',
            },
        ],
        origins: [],
    },
});

test.beforeEach(() => {
    SEEN.length = 0;
    ROUTES.clear();
});

test.describe('context credentials across redirects', () => {
    test('the request fixture sends none to another origin', async ({ request }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/land`));
        await fetchFor(request)(`${API}/start`);
        expect(JSON.stringify(SEEN[0]?.headers)).toContain(AMBIENT);
        expect(JSON.stringify(SEEN[1]?.headers)).not.toContain(AMBIENT);
        expect(SEEN[1]?.headers.cookie).toBeUndefined();
        expect(SEEN[1]?.headers.authorization).toBeUndefined();
    });

    test('page.request sends none to another origin', async ({ page }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/land`));
        await fetchFor(page.request)(`${API}/start`);
        expect(JSON.stringify(SEEN[0]?.headers)).toContain(AMBIENT);
        expect(JSON.stringify(SEEN[1]?.headers)).not.toContain(AMBIENT);
    });

    test('HTTP credentials do not answer a challenge from another origin', async ({
        playwright,
    }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/challenge`));
        ROUTES.set('away/challenge', (outgoing) => {
            outgoing.writeHead(401, { 'www-authenticate': 'Basic realm="away"' });
            outgoing.end();
        });
        // Only HTTP credentials, because an Authorization header would stop Playwright using them.
        const context = await playwright.request.newContext({ extraHTTPHeaders: {} });
        try {
            expect((await fetchFor(context)(`${API}/start`)).status).toBe(401);
            expect(SEEN.map(({ headers }) => headers.authorization)).toEqual([
                undefined,
                undefined,
            ]);
        } finally {
            await context.dispose();
        }
    });

    test('every hop of a chain stays clean', async ({ request }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/one`));
        ROUTES.set('away/one', redirect('/two'));
        ROUTES.set('away/two', redirect(`${THIRD}/three`));
        await fetchFor(request)(`${API}/start`);
        expect(SEEN).toHaveLength(4);
        expect(JSON.stringify(SEEN.slice(1))).not.toContain(AMBIENT);
    });

    test('a redirect within the origin keeps them', async ({ request }) => {
        ROUTES.set('api/start', redirect('/next'));
        await fetchFor(request)(`${API}/start`);
        expect(SEEN[1]?.headers.cookie).toBe(`session=${AMBIENT}`);
        expect(SEEN[1]?.headers['x-tenant-secret']).toBe(AMBIENT);
    });

    test('a chain that returns to the origin gets them back', async ({ request }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/bounce`));
        ROUTES.set('away/bounce', redirect(`${API}/back`));
        await fetchFor(request)(`${API}/start`);
        expect(SEEN[1]?.headers.cookie).toBeUndefined();
        expect(SEEN[2]?.headers.cookie).toBe(`session=${AMBIENT}`);
    });

    test('the origin of the first request is the boundary, even without a match', async ({
        request,
    }) => {
        ROUTES.set('away/start', redirect(`${API}/land`));
        await fetchFor(request)(`${AWAY}/start`, {
            headers: { authorization: `Bearer ${SECRET}` },
        });
        expect(SEEN[1]?.headers.authorization).toBeUndefined();
        expect(SEEN[1]?.headers.cookie).toBeUndefined();
    });

    test("another origin's cookies last for that chain only", async ({ request }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/set`));
        ROUTES.set('away/set', (outgoing) => {
            outgoing.writeHead(302, { location: '/read', 'set-cookie': 'away=1; Path=/' });
            outgoing.end();
        });
        await fetchFor(request)(`${API}/start`);
        expect(SEEN[2]?.headers.cookie).toBe('away=1');
        const { cookies } = await request.storageState();
        expect(cookies.map(({ name }) => name)).toEqual(['session']);
    });

    test('credentials in a Location are not sent to another origin', async ({ request }) => {
        const withUser = new URL('/land', AWAY);
        withUser.username = 'user';
        withUser.password = 'location-secret';
        ROUTES.set('api/start', redirect(withUser.href));
        await fetchFor(request)(`${API}/start`);
        expect(SEEN[1]?.headers.authorization).toBeUndefined();
    });
});

test.describe('transport errors', () => {
    test('a dropped connection does not show context credentials', async ({ request }) => {
        ROUTES.set('api/drop', hangUp);
        const text = printed(await rejection(fetchFor(request)(`${API}/drop`)));
        expect(text).not.toContain(AMBIENT);
        expect(text).toContain(API);
        expect(text).toMatch(/connection was closed|ECONNRESET/u);
    });

    test('a supplied query key is absent in every encoding', async ({ request }) => {
        ROUTES.set('api/drop', hangUp);
        const form = new URLSearchParams({ api_key: SECRET }).toString();
        const percent = `api_key=${encodeURIComponent(SECRET)}`;
        for (const query of [form, percent, percent.toLowerCase()]) {
            const text = printed(await rejection(fetchFor(request)(`${API}/drop?${query}`)));
            expect(text).not.toMatch(/dummy|api_key/u);
        }
    });

    test('a path parameter appears only as its template', async ({ request }) => {
        ROUTES.set('api/reset/path-secret', hangUp);
        const text = printed(
            await rejection(fetchFor(request)(`${API}/reset/path-secret`, undefined, 'reset')),
        );
        expect(text).not.toContain('path-secret');
        expect(text).toContain('/reset/{token}');
    });

    test('a refused connection still names its cause', async ({ request }) => {
        const error = await rejection(fetchFor(request)('http://127.0.0.1:1/x'));
        expect(printed(error)).toContain('ECONNREFUSED');
        expect(printed(error)).not.toContain(AMBIENT);
    });

    test('a failed redirect hop does not show its URL', async ({ request }) => {
        ROUTES.set('api/start', redirect(`${AWAY}/drop?signature=location-secret`));
        ROUTES.set('away/drop', hangUp);
        const text = printed(await rejection(fetchFor(request)(`${API}/start`)));
        expect(text).not.toContain('location-secret');
        expect(text).toContain('after a redirect to another origin');
    });

    test('an invalid Location does not show itself or the URL', async ({ request }) => {
        ROUTES.set('api/start', redirect('http://[location-secret'));
        const error = await rejection(fetchFor(request)(`${API}/start?api_key=url-secret`));
        expect(printed(error)).not.toMatch(/location-secret|url-secret/u);
        expect(printed(error)).toContain('invalid Location');
    });

    test('a redirect policy error does not show the path', async ({ request }) => {
        ROUTES.set('api/reset/path-secret', redirect('/elsewhere'));
        const send = fetchFor(request)(`${API}/reset/path-secret`, { redirect: 'error' }, 'reset');
        expect(printed(await rejection(send))).not.toContain('path-secret');
    });

    test('an invalid URL does not show itself', async ({ request }) => {
        const send = fetchFor(request)('http://[bad?api_key=url-secret');
        expect(printed(await rejection(send))).not.toContain('url-secret');
    });

    test('an invalid header does not show its value', async ({ request }) => {
        const send = fetchFor(request)(`${API}/x`, {
            headers: { authorization: 'Bearer header-secret\nsecond-line' },
        });
        expect(printed(await rejection(send))).not.toMatch(/header-secret|second-line/u);
    });

    test('a credential that cannot be a header names only its scheme', async ({ request }) => {
        const send = createPlaywrightFetch(request, {
            baseUrl: API,
            auth: { Token: () => 'credential-secret\nsecond-line' },
            securitySchemes: { Token: { type: 'http', scheme: 'bearer' } },
            operations: { x: { method: 'GET', path: '/x', security: [['Token']] } },
        });
        const text = printed(await rejection(send(`${API}/x`, undefined, 'x')));
        expect(text).not.toMatch(/credential-secret|second-line/u);
        expect(text).toContain('"Token"');
    });

    test('a generated client keeps its cause chain clean', async ({ request }) => {
        ROUTES.set('api/users', hangUp);
        const client = createApiClient({ ...USERS_API, baseUrl: API }, request);
        const error = await rejection(client.listUsers());
        expect(printed(error)).not.toContain(AMBIENT);
        expect(printed(error)).toContain('listUsers');
        expect(error).toHaveProperty('cause');
    });

    test('a generated client names the operation and template, never the URL', async ({
        request,
    }) => {
        ROUTES.set('api/users/424242', (outgoing) => {
            outgoing.writeHead(404, { 'content-type': 'application/json' });
            outgoing.end('{"token":"body-secret"}');
        });
        const client = createApiClient({ ...USERS_API, baseUrl: API }, request);
        const error = await rejection(client.getUserById({ path: { id: 424_242 } }));
        expect(error).toHaveProperty('message', 'getUserById failed with 404: GET /users/{id}');
    });

    test('a request that fails validation is not sent', async ({ request }) => {
        const client = createApiClient({ ...USERS_API, baseUrl: API }, request);
        // Not a literal, so that the wrong type reaches the SDK's own validation.
        const options = { path: { id: 'value-secret' as unknown as number } };
        const error = await rejection(client.getUserById(options));
        expect(error).toBeInstanceOf(ApiValidationError);
        expect(error).toHaveProperty('message', expect.stringContaining('was not sent'));
        expect(String(error)).not.toContain('value-secret');
        expect(SEEN).toHaveLength(0);
    });

    test('a generated client hides a header that the SDK rejects', async ({ request }) => {
        const client = createApiClient({ ...USERS_API, baseUrl: API }, request);
        // Not a literal, as `headers` is typed only for operations that declare header parameters.
        const options = {
            body: { name: 'Ada' },
            headers: { authorization: 'Bearer sdk-secret\nsecond-line' },
        };
        const error = await rejection(client.createUser(options));
        expect(printed(error)).not.toMatch(/sdk-secret|second-line/u);
        expect(printed(error)).toContain('createUser');
        expect(printed(error)).toContain('could not be built');
    });
});
