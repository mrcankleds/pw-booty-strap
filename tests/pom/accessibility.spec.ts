import type { Page, TestInfo } from '@playwright/test';
import {
    AccessibilityFixture,
    BaseComponent,
    expect,
    test,
    type IAccessibilityOptions,
} from '../../src/pom/index.ts';

/** A field without a label, which axe calls critical. */
const UNLABELLED = '<div class="form"><input id="email" /></div>';
/** Grey on white, which axe calls serious. */
const FAINT = '<p class="promo"><span style="color: #ccc; background: #fff">Sale</span></p>';
/** A tab index above zero, which is only bad advice: serious, and not part of WCAG. */
const ADVICE = '<button tabindex="5">Go</button>';

/** Shows a page that has no problems besides those of its content. */
async function show(page: Page, content: string): Promise<void> {
    await page.setContent(
        `<!doctype html><html lang="en"><head><title>Shop</title></head><body><main><h1>Shop</h1>${content}</main></body></html>`,
    );
}

/** Reads the rules in the last attachment. */
function attachedRules(testInfo: TestInfo): readonly string[] {
    const body = testInfo.attachments.findLast(({ name }) => name === 'accessibility.json')?.body;
    const { problems } = JSON.parse(String(body)) as { problems: { rule: string }[] };
    return problems.map(({ rule }) => rule).sort();
}

/** The message of a check that fails. */
async function messageOf(check: Promise<void>): Promise<string> {
    const error: unknown = await check.then(
        () => undefined,
        (reason: unknown) => reason,
    );
    return error instanceof Error ? error.message : '';
}

test('passes on a page without problems, and attaches the result', async ({
    page,
    accessibility,
}, testInfo) => {
    await show(page, '<label>Email <input /></label>');

    await accessibility.check();

    expect(attachedRules(testInfo)).toEqual([]);
});

test('fails with the rule, the element and where to read more, the worst first', async ({
    page,
    accessibility,
}, testInfo) => {
    await show(page, FAINT + UNLABELLED);

    const message = await messageOf(accessibility.check());

    expect(message).toMatch(/^2 accessibility problems\n/u);
    expect(message).toMatch(/1\. .+ \(label, critical\)\n {3}#email\n/u);
    expect(message).toMatch(/2\. .+ \(color-contrast, serious\)/u);
    expect(message).toContain('https://dequeuniversity.com/rules/axe/');
    expect(attachedRules(testInfo)).toEqual(['color-contrast', 'label']);
});

test('keeps private values out of the message and the report', async ({
    page,
    accessibility,
}, testInfo) => {
    await page.route('https://shop.test/**', async (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html lang="en"><head><title>Shop</title></head><body><main><h1>Shop</h1>
                <input value="PRIVATE" /><input value="PRIVATE-2" placeholder="" name="PRIVATE" />
                <a href="/reset?token=PRIVATE"></a><a href="/orders/PRIVATE"></a></main></body></html>`,
        }),
    );
    await page.goto('https://shop.test/basket?token=PRIVATE#PRIVATE');

    const message = await messageOf(accessibility.check());
    await accessibility.check(undefined, { failOn: 'never' });

    expect(message).toMatch(/^2 accessibility problems on https:\/\/shop\.test\/basket\?/u);
    expect(attachedRules(testInfo)).toEqual(['label', 'link-name']);
    const reports = testInfo.attachments.map(({ body }) => String(body));
    expect([message, ...reports].join('\n')).not.toContain('PRIVATE');
});

for (const [failOn, fails] of [
    ['serious', true],
    ['critical', false],
    ['never', false],
] as const) {
    test(`failOn: '${failOn}' ${fails ? 'fails' : 'passes'} on a serious problem, and still reports it`, async ({
        page,
        accessibility,
    }, testInfo) => {
        await show(page, FAINT);

        const message = await messageOf(accessibility.check(undefined, { failOn }));

        expect(message !== '').toBe(fails);
        expect(attachedRules(testInfo)).toEqual(['color-contrast']);
    });
}

test('checks the rules of the chosen standards only', async ({ page, accessibility }) => {
    await show(page, ADVICE);

    await accessibility.check();
    expect(
        await messageOf(accessibility.check(undefined, { standards: ['best-practice'] })),
    ).toContain('(tabindex, serious)');
});

test('checks one part of the page, and leaves nothing behind in it', async ({
    page,
    accessibility,
}) => {
    await show(page, `${UNLABELLED}<div class="fine">Fine</div>`);
    const form = new (class extends BaseComponent {})(page.locator('.form'));

    await accessibility.check(page.locator('.fine'));
    expect(await messageOf(accessibility.check(form))).toContain('(label, critical)');
    expect(await page.content()).not.toContain('data-accessibility-check');
});

test('refuses to check a part that is hidden', async ({ page, accessibility }) => {
    await show(page, `<dialog aria-label="Sign in">${UNLABELLED}</dialog>`);

    expect(await messageOf(accessibility.check(page.locator('dialog')))).toContain('Open it first');
});

test('applies a known problem with a target inside a frame', async ({ page, accessibility }) => {
    const frame = `<!doctype html><html lang='en'><head><title>Ad</title></head><body><main>${FAINT.replaceAll('"', "'")}</main></body></html>`;
    await show(page, `<iframe title="Ad" srcdoc="${frame}"></iframe>`);
    await expect(page.frameLocator('iframe').locator('.promo')).toBeVisible();

    expect(await messageOf(accessibility.check())).toContain('(color-contrast, serious)');
    await accessibility.check(undefined, {
        known: [{ rule: 'color-contrast', target: '.promo', reason: 'Rebrand' }],
    });
});

test.describe('known problems', () => {
    const known = [{ rule: 'color-contrast', target: '.promo', reason: 'Rebrand' }];

    test('do not fail the check, also inside the element that is named', async ({
        page,
        accessibility,
    }) => {
        await show(page, FAINT);

        expect(await messageOf(accessibility.check(undefined, { known }))).toBe('');
    });

    test('still fail elsewhere, and for another rule', async ({ page, accessibility }) => {
        await show(page, `${FAINT}<div>${FAINT.replace('promo', 'terms')}</div>${UNLABELLED}`);

        const message = await messageOf(accessibility.check(undefined, { known }));

        expect(message).toContain('.terms');
        expect(message).not.toContain('.promo');
        expect(message).toContain('(label, critical)');
    });

    test('are noted once they are gone', async ({ page, accessibility }, testInfo) => {
        await show(page, 'Nothing wrong here');

        await accessibility.check(undefined, { known });

        expect(testInfo.annotations).toEqual([
            {
                type: 'accessibility',
                description:
                    'The known problem "color-contrast" at .promo is gone. Remove it from `known`.',
            },
        ]);
    });

    test('work inside a shadow root', async ({ page, accessibility }) => {
        await show(page, '<section id="host"></section>');
        await page.evaluate(
            `document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(FAINT)}`,
        );

        expect(await messageOf(accessibility.check())).toContain('(color-contrast, serious)');
        await accessibility.check(undefined, { known });
    });
});

test.describe('with options in the config', () => {
    const accessibilityOptions: IAccessibilityOptions = {
        failOn: 'critical',
        known: [{ rule: 'label', reason: 'Ticket 1' }],
    };
    test.use({ accessibilityOptions });

    test('a call keeps them, and adds its own', async ({ page, accessibility }, testInfo) => {
        await show(page, FAINT + UNLABELLED);

        await accessibility.check();
        await accessibility.check(undefined, {
            failOn: 'serious',
            known: [{ rule: 'color-contrast', reason: 'Ticket 2' }],
        });

        expect(testInfo.annotations).toEqual([]);
    });
});

test('can be made for another page', async ({ context }, testInfo) => {
    const second = await context.newPage();
    await show(second, UNLABELLED);

    const checks = new AccessibilityFixture(second, testInfo);

    expect(await messageOf(checks.check())).toContain('(label, critical)');
});

/** Two tiny buttons side by side, which only WCAG 2.2 forbids. */
const CRAMPED =
    '<div><button style="width:10px;height:10px;padding:0;border:0" aria-label="a"></button><button style="width:10px;height:10px;padding:0;border:0" aria-label="b"></button></div>';
/** A wrong `autocomplete`, which WCAG 2.1 added. */
const AUTOCOMPLETE = '<label>Email <input autocomplete="nope" /></label>';

test('checks WCAG 2.1 and 2.2 rules by default', async ({ page, accessibility }, testInfo) => {
    await show(page, CRAMPED + AUTOCOMPLETE);

    await messageOf(accessibility.check());

    expect(attachedRules(testInfo)).toEqual(['autocomplete-valid', 'target-size']);
});

test.describe('in other colours', () => {
    /** Colours that are too faint only when the system asks for a dark screen, or for more contrast. */
    const themed = `<style>
        .dark, .more { color: #000; background: #fff; transition: color 0.2s }
        @media (prefers-color-scheme: dark) { .dark { color: #ccc } }
        @media (prefers-contrast: more) { .more { color: #ccc } }
        </style><p class="dark">Sale</p><p class="more">Offer</p>`;

    test('finds nothing without `modes`', async ({ page, accessibility }) => {
        await show(page, themed);

        expect(await messageOf(accessibility.check())).toBe('');
    });

    for (const [mode, element] of [
        ['dark', '.dark'],
        ['high-contrast', '.more'],
    ] as const) {
        test(`names what is wrong only in ${mode} mode, and restores the page`, async ({
            page,
            accessibility,
        }) => {
            await show(page, themed);

            const message = await messageOf(accessibility.check(undefined, { modes: [mode] }));

            expect(message).toMatch(/^1 accessibility problem\n/u);
            expect(message).toContain(`(color-contrast, serious) in ${mode} mode\n   ${element}\n`);
            await accessibility.check();
        });
    }

    test('reports a problem of every colour once', async ({ page, accessibility }, testInfo) => {
        await show(page, UNLABELLED);

        const message = await messageOf(
            accessibility.check(undefined, { modes: ['dark', 'high-contrast', 'dark'] }),
        );

        expect(message).toMatch(/^1 accessibility problem\n/u);
        expect(message).not.toContain('mode');
        expect(attachedRules(testInfo)).toEqual(['label']);
    });

    test.describe('when the tests are dark already', () => {
        test.use({ colorScheme: 'dark' });

        test('stays dark afterwards', async ({ page, accessibility }) => {
            await show(page, '<p>Sale</p>');

            await accessibility.check(undefined, { modes: ['high-contrast'] });

            expect(await page.evaluate('matchMedia("(prefers-color-scheme: dark)").matches')).toBe(
                true,
            );
        });
    });
});
