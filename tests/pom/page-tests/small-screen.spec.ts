// The generated test of a small screen: what makes a page scroll sideways, and what does not.

import type { Page } from '@playwright/test';
import { defineConfig } from '../../../src/define-config.ts';
import { definePage, expect, PageTests, test } from '../../../src/pom/index.ts';

// Some tests wait for a page that never fits, so they run side by side.
test.describe.configure({ mode: 'parallel' });

const SITE = 'https://site.test';

class ShopPage extends definePage({
    path: `${SITE}/shop`,
    sections: { header: { title: (root) => root.getByRole('heading') } },
}) {}

const TESTS = new PageTests('ShopPage', ShopPage);

/** Serves a page with this content. */
async function serve(page: Page, content: string): Promise<void> {
    await page.route(`${SITE}/**`, async (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width">
                <title>Shop</title><style>body { margin: 0 }</style><h1>Shop</h1>${content}</html>`,
        }),
    );
}

/** Why the page does not fit. */
async function problemOf(step: Promise<unknown>): Promise<string> {
    const error: unknown = await step.then(
        () => undefined,
        (reason: unknown) => reason,
    );
    return error instanceof Error ? error.message : '';
}

for (const [what, content] of [
    ['wraps', '<p>A long text that goes to the next line when there is no more room for it.</p>'],
    ['is exactly as wide', '<div style="width: 320px">Wide</div>'],
    [
        'changes its layout',
        '<style>div { width: 600px } @media (max-width: 400px) { div { width: auto } }</style><div>Menu</div>',
    ],
    [
        'changes its layout with a slow script',
        `<div style="width: 600px">Menu</div><script>
         addEventListener('resize', () => setTimeout(() => {
             document.querySelector('div').style.width = 'auto';
         }, 300));</script>`,
    ],
    [
        'has a wide table that scrolls by itself',
        '<div style="overflow-x: auto"><table style="width: 900px"><td>Price</td></table></div>',
    ],
    [
        'cuts off what sticks out',
        '<style>body { overflow-x: hidden }</style><p style="width: 600px">A</p>',
    ],
    [
        'hides a link for screen readers outside the screen',
        '<a href="#main" style="position: absolute; left: -9999px">Skip</a>',
    ],
] as const) {
    test(`a page that ${what} fits`, async ({ page, web }) => {
        await serve(page, content);

        await TESTS.expectFitsSmallScreen({ web });
    });
}

for (const [what, content, expected] of [
    [
        'has a wide table',
        '<main><table id="prices" class="big blue bold" style="width: 500px"><td>Price</td></table></main>',
        'table#prices.big.blue sticks out by 180 pixels',
    ],
    [
        'is too wide itself',
        '<style>body { min-width: 960px }</style><div>Old</div>',
        'body sticks out by 640 pixels',
    ],
    [
        'has a word that does not break',
        `<p class="code">${'x'.repeat(120)}</p>`,
        'p.code sticks out by',
    ],
    [
        'reads from right to left',
        '<script>document.documentElement.dir = "rtl"</script><nav style="width: 400px">Menu</nav>',
        'nav sticks out by 80 pixels',
    ],
    [
        'is too wide because of a decoration',
        '<style>p { position: relative } p::after { content: ""; position: absolute; left: 0; width: 420px; height: 1px }</style><p>Sale</p>',
        'the page is 100 pixels too wide',
    ],
] as const) {
    test(`a page that ${what} does not fit, and the reason is named`, async ({ page, web }) => {
        await serve(page, content);

        const problem = await problemOf(TESTS.expectFitsSmallScreen({ web }));

        expect(problem).toContain('ShopPage should not scroll sideways on a screen of 320 pixels');
        expect(problem).toContain(`"${expected}`);
        // Only the element to blame, not everything inside it.
        expect(problem.match(/sticks out by|too wide/gu)).toHaveLength(1);
    });
}

test('at most three elements are named, the widest first', async ({ page, web }) => {
    const items = [400, 700, 500, 600].map(
        (width) => `<p id="w${width}" style="width: ${width}px">A</p>`,
    );
    await serve(page, items.join(''));

    const problem = await problemOf(TESTS.expectFitsSmallScreen({ web }));

    expect(problem.match(/p#w\d+/gu)).toEqual(['p#w700', 'p#w600', 'p#w500']);
});

test('a wider screen can be asked for, and is named when the page does not fit', async ({
    page,
    web,
}) => {
    await serve(page, '<div style="width: 360px">Wide</div>');

    await TESTS.expectFitsSmallScreen({ web }, 375);
    expect(await problemOf(TESTS.expectFitsSmallScreen({ web }, 340))).toContain(
        'ShopPage should not scroll sideways on a screen of 340 pixels',
    );
});

test('a generated test uses the current config width', async ({ page, web }) => {
    await serve(page, '<div style="width: 360px">Wide</div>');
    defineConfig({ ui: { smallScreens: { width: 375 } } });
    try {
        expect(TESTS.smallScreenWidth()).toBe(375);
        await TESTS.expectFitsSmallScreen({ web });
    } finally {
        defineConfig({});
    }
});

test('`smallScreens: false` skips the test, and nothing else does', async ({ page, web }) => {
    await serve(page, '');
    const testsWith = (smallScreens: boolean) =>
        new PageTests('ShopPage', ShopPage, { smallScreens });

    await testsWith(true).expectFitsSmallScreen({ web });
    await expect(testsWith(false).expectFitsSmallScreen({ web })).rejects.toThrow(
        'page-data.ts turns the test of a small screen off for ShopPage.',
    );
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});
