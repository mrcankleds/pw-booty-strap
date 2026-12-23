import { TARGETS } from './harness/manifest/index.ts';
import { servedPath } from './harness/server.ts';
import { expect, test } from './harness/fixtures.ts';
import { apgPath } from './harness/aria.ts';

test.describe('network isolation', () => {
    test('refuses the external stylesheet an APG page links', async ({ page, blocked }) => {
        await page.goto(apgPath('accordion', 'accordion'));

        expect(blocked).toContain('https://www.w3.org/StyleSheets/TR/2016/base.css');
        expect(blocked.every((url) => !url.startsWith('http://127.0.0.1'))).toBe(true);
    });

    test('refuses fetches and websockets to any non-loopback host', async ({ page, blocked }) => {
        await page.goto(apgPath('accordion', 'accordion'));

        const outcome = await page.evaluate(async () => {
            const fetched = await fetch('https://blocked.invalid/analytics').then(
                () => 'sent',
                () => 'refused',
            );
            const socket = await new Promise<string>((resolve) => {
                const ws = new WebSocket('wss://blocked.invalid/socket');
                ws.addEventListener('open', () => {
                    resolve('open');
                });
                ws.addEventListener('close', () => {
                    resolve('closed');
                });
                ws.addEventListener('error', () => {
                    resolve('closed');
                });
            });
            return { fetched, socket };
        });

        expect(outcome).toEqual({ fetched: 'refused', socket: 'closed' });
        expect(blocked).toContain('https://blocked.invalid/analytics');
        // A refused handshake also closes the socket, so prove that the route refused it.
        expect(blocked).toContain('wss://blocked.invalid/socket');
    });

    test('refuses popups and workers the same way', async ({ page, blocked }) => {
        await page.goto(apgPath('accordion', 'accordion'));

        // A string, because this project type-checks without the DOM library.
        await page.evaluate(`
            window.open('https://blocked.invalid/popup');
            const source = "fetch('https://blocked.invalid/worker').catch(() => undefined)";
            new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
            undefined;
        `);

        await expect.poll(() => blocked).toContain('https://blocked.invalid/popup');
        await expect.poll(() => blocked).toContain('https://blocked.invalid/worker');
    });
});

test.describe('static server', () => {
    test('serves manifest files only', async ({ request, baseURL }) => {
        const listed = await request.get(`${baseURL}${servedPath(TARGETS.aria, 'LICENSE.md')}`);
        expect(listed.status()).toBe(200);

        for (const path of [
            '/aria/package.json',
            '/aria/content/../../etc/hosts',
            '/aria/%2e%2e/%2e%2e/etc/hosts',
            '/aria/content/patterns/accordion/examples/',
            '/',
        ]) {
            const response = await request.get(`${baseURL}${path}`, { maxRedirects: 0 });
            expect(response.status(), path).toBe(404);
        }
        const post = await request.post(`${baseURL}/aria/LICENSE.md`);
        expect(post.status()).toBe(405);
    });

    test('binds to the loopback interface only', ({ baseURL }) => {
        expect(new URL(baseURL ?? '').hostname).toBe('127.0.0.1');
    });
});
