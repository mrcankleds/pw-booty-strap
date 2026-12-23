import { createServer } from 'node:http';
import { BaseLocator, BasePage, expect, test } from '../../src/pom/index.ts';

/** A local server so that `http` (which bypasses page routing) can be tested offline. */
const SERVER = createServer((request, response) => {
    if (request.url === '/api/users') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ users: ['ann'] }));
        return;
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<h1>Home</h1>');
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${ADDRESS.port}`;

class HomePage extends BasePage {
    public readonly path = '/';
    public readonly heading = new BaseLocator(this.page.getByRole('heading', { name: 'Home' }));
}

class UsersPage extends BasePage<{ apiUrl: string }> {
    public readonly path = '/users';
}

test.use({ baseURL: ORIGIN, apiUrl: `${ORIGIN}/api` });

test.afterAll(async () => {
    await new Promise((resolve) => {
        SERVER.close(resolve);
    });
});

test.describe('web', () => {
    test('open creates the page object and navigates to its path', async ({ web, page }) => {
        const home = await web.open(HomePage);
        await home.heading.expectVisible();
        expect(page.url()).toBe(`${ORIGIN}/`);
    });

    test('create passes options through and does not navigate', ({ web, page }) => {
        const users = web.create(UsersPage, { apiUrl: `${ORIGIN}/api` });
        expect(users.page).toBe(page);
        expect(users.api.url('/users')).toBe(`${ORIGIN}/api/users`);
        expect(page.url()).toBe('about:blank');
    });

    test('create requires options when the page requires them', ({ web }) => {
        // Compile-time check: `bun run typecheck` fails if this stops being an error.
        // @ts-expect-error -- UsersPage needs { apiUrl }
        const missing = web.create(UsersPage);
        expect(missing).toBeInstanceOf(UsersPage);
    });
});

test.describe('api', () => {
    test('sends requests relative to apiUrl', async ({ http }) => {
        const response = await http.get('/users');
        await expect(response).toBeOK();
        expect(await response.json()).toEqual({ users: ['ann'] });
    });
});
