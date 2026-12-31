import { BaseLocator, BasePage, expect, test } from '../../src/pom/index.ts';
import { startServer } from '../../src/lib/testing/start-server.ts';

/** A local server so that `http` (which bypasses page routing) can be tested offline. */
const { origin: ORIGIN } = await startServer((request, response) => {
    if (request.url === '/api/users') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ users: ['ann'] }));
        return;
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<h1>Home</h1>');
});

class HomePage extends BasePage {
    public readonly path = '/';
    public readonly heading = new BaseLocator(this.page.getByRole('heading', { name: 'Home' }));
}

class UsersPage extends BasePage<{ apiUrl: string }> {
    public readonly path = '/users';
}

test.use({ baseURL: ORIGIN, apiUrl: `${ORIGIN}/api` });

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
