// These run in Chromium only: elsewhere, asking for the fixture skips the test.

import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TestInfo } from '@playwright/test';
import { expect, test } from '../../src/pom/index.ts';

/** What Lighthouse asked the site for. */
const REQUESTS: IncomingMessage[] = [];

/** A page without anything to complain about. */
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shop</title>
    <meta name="description" content="A shop"><meta name="viewport" content="width=device-width">
    </head><body><h1>Shop</h1></body></html>`;

/** Sends a visitor away whose browser has not stored that they are a member. */
const MEMBERS_ONLY = `${PAGE}<script>
    if (localStorage.getItem('member') !== 'yes') location.href = '/login';
    </script>`;

/** Sends a visitor away whose tab does not hold a login. */
const TAB_ONLY = `${PAGE}<script>
    if (sessionStorage.getItem('login') !== 'ada') location.href = '/login';
    </script>`;

/** A page without a document type, which is bad practice. */
const POOR_PAGE = '<title>Shop</title><h1>Shop</h1>';

let server: Server;
let site = '';

test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
    server = createServer((request, response) => {
        REQUESTS.push(request);
        const { url = '', headers } = request;
        if (url.startsWith('/broken')) {
            // Without any content, Lighthouse would wait half a minute for some.
            response.writeHead(500, { 'content-type': 'text/html' }).end(PAGE);
        } else if (url.startsWith('/shop') && headers.cookie !== 'session=1') {
            response.writeHead(302, { location: '/login' }).end();
        } else if (url === '/robots.txt') {
            response.writeHead(404).end();
        } else {
            const member = url.startsWith('/shop') ? MEMBERS_ONLY : PAGE;
            const content = url === '/tab' ? TAB_ONLY : member;
            response.setHeader('content-type', 'text/html');
            response.end(url === '/poor' ? POOR_PAGE : content);
        }
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
    site = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

test.afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => {
        server.close(resolve);
    });
});

/** Reads the names and values of the scores in the report. */
function attachedScores(testInfo: TestInfo): Readonly<Record<string, number>> {
    const body = testInfo.attachments.find(({ name }) => name === 'lighthouse.json')?.body;
    const { scores } = JSON.parse(String(body)) as { scores: { title: string; score: number }[] };
    return Object.fromEntries(scores.map(({ title, score }) => [title, score]));
}

test('checks a page behind a sign-in, and attaches the scores without private values', async ({
    page,
    context,
    lighthouse,
}, testInfo) => {
    await context.addCookies([{ name: 'session', value: '1', url: site }]);
    await page.goto(`${site}/login`);
    await page.evaluate("localStorage.setItem('member', 'yes')");
    await page.goto(`${site}/shop?token=PRIVATE`);

    await lighthouse.check({ fullReport: true });

    expect(Object.keys(attachedScores(testInfo))).toEqual([
        'Performance',
        'Accessibility',
        'Best Practices',
        'SEO',
        'Agentic Browsing',
    ]);
    const [scores, report] = testInfo.attachments;
    expect(String(scores?.body)).not.toContain('PRIVATE');
    expect(report?.name).toBe('lighthouse.html');
    expect(String(report?.body)).toContain('<!doctype html>');
});

test('checks a page whose saved login is in sessionStorage', async ({
    page,
    lighthouse,
}, testInfo) => {
    await page.goto(`${site}/login`);
    // What a saved login holds, and what it put back in this tab.
    await page.evaluate(`localStorage.setItem('pw-booty-strap:session', '{"login":"ada"}')`);
    await page.evaluate("sessionStorage.setItem('login', 'ada')");
    await page.goto(`${site}/tab`);

    await lighthouse.check({
        desktop: { performance: false, bestPractices: false, agenticBrowsing: false },
    });
    expect(Object.keys(attachedScores(testInfo))).toEqual(['Accessibility', 'SEO']);
});

test('says what lowers a score, and leaves out what is turned off', async ({
    page,
    lighthouse,
}, testInfo) => {
    await page.goto(`${site}/poor`);

    await lighthouse.check({
        desktop: {
            accessibility: false,
            bestPractices: false,
            seo: 10,
            agenticBrowsing: false,
        },
    });
    expect(Object.keys(attachedScores(testInfo))).toEqual(['Performance', 'SEO']);

    await expect(
        lighthouse.check({ desktop: { performance: false, bestPractices: 100, seo: false } }),
    ).rejects.toThrow(
        /^1 Lighthouse score is too low on http:\/\/127\.0\.0\.1:\d+\/poor \(desktop\)\n\nBest Practices: \d+, and at least 100 is needed\n {3}.+ \([\w-]+/u,
    );
});

test('refuses a page that does not open by its address', async ({ page, lighthouse }) => {
    await expect(lighthouse.check()).rejects.toThrow('this page has no web address');

    // The login only exists in the page itself.
    await page.route('**/shop', async (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>Shop</title>' }),
    );
    await page.goto(`${site}/shop`);
    await expect(lighthouse.check()).rejects.toThrow('/shop, but was sent to http://127');
});

test('says why a page cannot be checked', async ({ page, lighthouse }) => {
    await page.goto(`${site}/broken`);

    await expect(lighthouse.check()).rejects.toThrow(
        /^Lighthouse could not check the page: .*500/u,
    );
});

test.describe('on a phone', () => {
    test.use({
        isMobile: true,
        extraHTTPHeaders: { 'x-shop': 'demo' },
        lighthouseOptions: { mobile: { accessibility: false, seo: false, agenticBrowsing: false } },
    });

    test('checks the page as a phone shows it, with the settings of the config', async ({
        page,
        lighthouse,
    }, testInfo) => {
        await page.goto(site);
        REQUESTS.length = 0;

        await lighthouse.check({ mobile: { bestPractices: 'report' } });

        expect(Object.keys(attachedScores(testInfo))).toEqual(['Performance', 'Best Practices']);
        expect(REQUESTS[0]?.headers['user-agent']).toContain('Mobile');
        expect(REQUESTS[0]?.headers).toHaveProperty('x-shop', 'demo');
    });
});

test('checks on the other device when the test asks for it', async ({
    page,
    lighthouse,
}, testInfo) => {
    await page.goto(site);
    REQUESTS.length = 0;

    await lighthouse.check({ mobile: { performance: 'report', seo: false } }, 'mobile');

    expect(REQUESTS[0]?.headers['user-agent']).toContain('Mobile');
    expect(Object.keys(attachedScores(testInfo))).not.toContain('SEO');
    expect(String(testInfo.attachments[0]?.body)).toContain('"device": "mobile"');
    expect(testInfo.annotations.map(({ description }) => description)).toEqual([
        expect.stringMatching(/^mobile: Performance \d+, .+Best Practices \d+ \(at least 80\)/u),
    ]);
});

test.describe('with one device', () => {
    test.use({ lighthouseOptions: { mobile: false } });

    test('is skipped on the other', async ({ page, lighthouse }) => {
        await page.goto(site);

        await expect(lighthouse.check({}, 'mobile')).rejects.toThrow('turn `mobile` off');

        // Skipping marked this test as skipped too.
        test.info().expectedStatus = 'passed';
    });
});

test('is skipped when every check is off', async ({ page, lighthouse }) => {
    await page.goto(`${site}/login`);

    await expect(
        lighthouse.check({
            desktop: {
                performance: false,
                accessibility: false,
                bestPractices: false,
                seo: false,
                agenticBrowsing: false,
            },
        }),
    ).rejects.toThrow('turn every check off');

    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});
