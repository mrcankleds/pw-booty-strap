// The generated keyboard test: what Tab must reach, what it need not, and what holds on to the focus.
// Not in WebKit, where Tab leaves out links: `keyboard-webkit.spec.ts` has that.

import type { Page } from '@playwright/test';
import {
    button,
    definePage,
    expect,
    PageTests,
    test,
    type IAnyPageSettings,
} from '../../../src/pom/index.ts';

test.describe.configure({ mode: 'parallel' });

const SITE = 'https://site.test';

class ShopPage extends definePage({
    path: `${SITE}/shop`,
    sections: {
        header: { title: (root) => root.getByRole('heading') },
        main: { target: (root) => root.locator('#target'), save: button('Save') },
    },
}) {}

/** Serves a page with this content, a part to reach and a button after it. */
async function serve(page: Page, content: string): Promise<void> {
    await page.route(`${SITE}/**`, async (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html lang="en"><title>Shop</title><h1>Shop</h1>${content}<button>Save</button></html>`,
        }),
    );
}

/** Runs the test, and gives the message when it fails. */
async function problemOf(
    web: Parameters<PageTests<ShopPage>['open']>[0]['web'],
    settings?: IAnyPageSettings,
): Promise<string> {
    const error: unknown = await new PageTests('ShopPage', ShopPage, settings)
        .expectWorksWithKeyboard({ web })
        .then(
            () => undefined,
            (reason: unknown) => reason,
        );
    return error instanceof Error ? error.message : '';
}

for (const [what, content] of [
    ['a link', '<a id="target" href="/help">Help</a>'],
    ['a field that has the focus already', '<a href="/">Home</a><input id="target" autofocus>'],
    ['a control made by hand', '<div id="target" role="button" tabindex="0">Buy</div>'],
    ['something that is no control', '<p id="target">Text</p>'],
    ['a disabled button', '<button id="target" disabled>Buy</button>'],
    [
        'the second of two radio buttons',
        '<input type="radio" name="size" checked><input id="target" type="radio" name="size">',
    ],
    [
        'a tab that the arrow keys go to',
        '<div role="tablist"><button role="tab">A</button><button id="target" role="tab" tabindex="-1">B</button></div>',
    ],
    [
        'a button inside a custom element',
        '<my-buy id="target" role="button"></my-buy><script>document.querySelector("my-buy").attachShadow({ mode: "open", delegatesFocus: true }).innerHTML = "<button>Buy</button>"</script>',
    ],
    [
        'a link after a frame with several',
        '<iframe srcdoc="<button>1</button><button>2</button><button>3</button>"></iframe><a id="target" href="/help">Help</a>',
    ],
] as const) {
    test(`passes with ${what}`, async ({ page, web }) => {
        await serve(page, content);

        expect(await problemOf(web)).toBe('');
    });
}

for (const [what, content] of [
    ['a button without a place', '<div id="target" role="button">Buy</div>'],
    ['a link without an address', '<a id="target" onclick="">Buy</a>'],
    ['a control that is taken out', '<button id="target" tabindex="-1">Buy</button>'],
] as const) {
    test(`names ${what}, unless page-data.ts says to ignore it`, async ({ page, web }) => {
        await serve(page, content);

        const problem = await problemOf(web);

        expect(problem).toContain('The Tab key should reach these parts of ShopPage.');
        expect(problem).toContain('"main.target"');
        expect(problem).not.toContain('"main.save"');
        expect(await problemOf(web, { keyboard: { ignore: ['main.target'] } })).toBe('');
    });
}

for (const [what, content, expected] of [
    [
        'the first element',
        '<textarea id="target" class="editor" onkeydown="if (event.key === \'Tab\') event.preventDefault()"></textarea>',
        'textarea#target.editor',
    ],
    [
        'two elements further on',
        `<a href="/">Home</a><button id="target">One</button><button id="two">Two</button>
             <script>two.onkeydown = (event) => { event.preventDefault(); target.focus(); };</script>`,
        'button#target',
    ],
] as const) {
    test(`fails when the focus gets stuck on ${what}`, async ({ page, web }) => {
        await serve(page, content);

        const problem = await problemOf(web);

        expect(problem).toContain('The Tab key should not get stuck on ShopPage.');
        expect(problem).toContain(`"${expected}"`);
    });
}

test('names a part to ignore that the page does not have', async ({ page, web }) => {
    await serve(page, '<p id="target">Text</p>');

    expect(await problemOf(web, { keyboard: { ignore: ['main.old'] } })).toContain(
        'ShopPage has no part "main.old"',
    );
});

test('`keyboard: false` skips the test', async ({ page, web }) => {
    await serve(page, '<p id="target">Text</p>');

    expect(await problemOf(web, { keyboard: false })).toContain(
        'page-data.ts turns the keyboard test off for ShopPage.',
    );
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});
