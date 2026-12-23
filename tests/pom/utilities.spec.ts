import { errors, expect, test, type Page } from '@playwright/test';
import { BasePage } from '../../src/pom/index.ts';

const ORIGIN = 'http://app.test';

class AppPage extends BasePage {
    public readonly path = `${ORIGIN}/`;
}

class ApiPage extends BasePage<{ apiUrl: string }> {
    public readonly path = `${ORIGIN}/`;
}

const HTML = '<p>App</p>';

/** Answers matching requests with one status. */
const answer = async (page: Page, url: string, status: number): Promise<void> => {
    await page.route(url, async (route) => route.fulfill({ status, json: {} }));
};

test.describe('util', () => {
    test.beforeEach(async ({ page }) => {
        await page.route(`${ORIGIN}/`, async (route) =>
            route.fulfill({ contentType: 'text/html', body: HTML }),
        );
    });

    test('network.wait.forResponse resolves with the matching response', async ({ page }) => {
        const app = await new AppPage(page).goto();
        await answer(page, '**/api/ping', 201);
        const [response] = await Promise.all([
            app.util.network.wait.forResponse(/\/api\/ping$/u),
            page.evaluate(async () => fetch('/api/ping')),
        ]);
        expect(response.status()).toBe(201);
    });

    test('api exists only when apiUrl is given, and joins paths cleanly', ({ page }) => {
        const plain = new AppPage(page);
        expect(plain).not.toHaveProperty('api');
        const configured = new ApiPage(page, { apiUrl: 'http://api.test/v1/' });
        expect(configured.api.baseUrl).toBe('http://api.test/v1');
        expect(configured.api.url('users')).toBe('http://api.test/v1/users');
        expect(configured.api.url('/users')).toBe('http://api.test/v1/users');
        expect(configured.api.url('//users/1')).toBe('http://api.test/v1/users/1');
    });
});

test.describe('network.wait.forResponse URL and status matching', () => {
    test.use({ baseURL: ORIGIN });

    test.beforeEach(async ({ page }) => {
        let attempts = 0;
        await page.route(`${ORIGIN}/**`, async (route) => {
            const { pathname } = new URL(route.request().url());
            if (pathname === '/api/retry') {
                attempts += 1;
                await route.fulfill({ status: attempts === 1 ? 500 : 200, body: '' });
                return;
            }
            await route.fulfill({ contentType: 'text/html', body: HTML });
        });
        await page.goto('/');
    });

    /** Fetches each path in turn from the page. */
    const fetchAll = async (page: Page, paths: readonly string[]): Promise<void> => {
        await page.evaluate(async (urls) => {
            for (const url of urls) {
                await fetch(url);
            }
        }, paths);
    };

    test('matches a glob as Playwright does', async ({ page }) => {
        const app = new AppPage(page);
        const [response] = await Promise.all([
            app.util.network.wait.forResponse('**/api/users', { timeout: 2_000 }),
            fetchAll(page, ['/api/users']),
        ]);
        expect(response.url()).toBe(`${ORIGIN}/api/users`);
    });

    test('resolves a relative URL against baseURL, not as a substring', async ({ page }) => {
        const app = new AppPage(page);
        for (const options of [{}, { status: 200 }]) {
            const [response] = await Promise.all([
                app.util.network.wait.forResponse('/api/users', options),
                fetchAll(page, ['/v2/api/users', '/api/users']),
            ]);
            expect(response.url()).toBe(`${ORIGIN}/api/users`);
        }
    });

    test('catches a 200 that immediately follows a 500', async ({ page }) => {
        const app = new AppPage(page);
        const [response] = await Promise.all([
            app.util.network.wait.forResponse('**/api/retry', { status: 200, timeout: 2_000 }),
            fetchAll(page, ['/api/retry', '/api/retry']),
        ]);
        expect(response.status()).toBe(200);
    });

    test('waits once per URL match and misses none in rapid bursts', async ({ page }) => {
        const bursts = 50;
        const statuses = [500, 500, 201];
        let wanted = 0;
        await page.route(`${ORIGIN}/api/burst`, async (route) => {
            const status = statuses[wanted % statuses.length] ?? 201;
            wanted += 1;
            await route.fulfill({ status, body: '' });
        });
        let waits = 0;
        const original = page.waitForResponse.bind(page);
        page.waitForResponse = async (urlOrPredicate, options) => {
            waits += 1;
            return original(urlOrPredicate, options);
        };
        const { wait } = new AppPage(page).util.network;
        const paths = ['/a', '/api/burst', '/b', '/api/burst', '/c', '/api/burst', '/d'];

        for (let burst = 0; burst < bursts; burst += 1) {
            const [response] = await Promise.all([
                wait.forResponse('**/api/burst', { status: 201, timeout: 5_000 }),
                page.evaluate(
                    async (urls) => Promise.all(urls.map(async (url) => (await fetch(url)).status)),
                    paths,
                ),
            ]);
            expect(response.status()).toBe(201);
        }

        // One wait per URL match, plus one that keeps the overall timeout.
        expect(waits).toBeLessThanOrEqual(bursts * (statuses.length + 1));
    });

    test('names the URL and status when it times out', async ({ page }) => {
        const { wait } = new AppPage(page).util.network;
        await expect(wait.forResponse('**/api/never', { timeout: 200 })).rejects.toThrow(
            'No response matched URL "**/api/never" within 200 ms',
        );
        await expect(
            wait.forResponse('**/api/never?token=abc', { status: 201, timeout: 200 }),
        ).rejects.toThrow('No response matched URL "**/api/never?…" with status 201 within 200 ms');
        await expect(wait.forResponse(/never$/u, { status: 201, timeout: 200 })).rejects.toThrow(
            'No response matched URL /never$/u with status 201',
        );
    });

    test("follows the page's default timeout when none is given", async ({ page }) => {
        page.setDefaultTimeout(300);
        const { wait } = new AppPage(page).util.network;
        for (const options of [{}, { status: 200 }]) {
            await expect(wait.forResponse('**/api/never', options)).rejects.toThrow(
                errors.TimeoutError,
            );
        }
    });
});
