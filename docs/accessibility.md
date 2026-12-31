# Accessibility

Check that people with a disability can use your pages. The checks run
[axe](https://github.com/dequelabs/axe-core) inside your tests. [Back to the index](README.md).

**On this page:** [Installation](#installation) · [A First Check](#a-first-check) ·
[Settings](#settings) · [Dark Mode and High Contrast](#dark-mode-and-high-contrast) · [Known Problems](#known-problems) · [Reports](#reports) ·
[Generated Checks](#generated-checks) · [Limits](#limits)

## Installation

The checks need one more package. Projects created with `--pom` have it already.

```sh
npm install --save-dev @axe-core/playwright
```

It is optional. You only need it if your tests check accessibility.

## A First Check

The `accessibility` fixture comes with the `test` of `pw-booty-strap/pom`, and with the
generated `test` of your APIs. `check()` without anything checks the whole page. To check one part,
pass a component, an element or a locator.

```ts
// tests/shop-accessibility.spec.ts
import { TAGS } from 'pw-booty-strap';
import { Dialog, button, definePage, test } from 'pw-booty-strap/pom';

class ShopPage extends definePage({
    path: '/',
    sections: {
        header: { basketButton: button(/^Basket/) },
        basket: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Basket' }), { closeButton: 'Close' }),
    },
}) {}

test(
    'the shop is accessible',
    { tag: [TAGS.check.accessibility] },
    async ({ web, accessibility }) => {
        const shop = await web.open(ShopPage);
        await accessibility.check();

        // A dialog can only be checked while it is open.
        await shop.header.basketButton.click();
        await accessibility.check(shop.basket);
    },
);
```

A check fails with a list of problems. Each one has the rule, the elements and a link that explains it.
A check of a hidden part, such as a closed dialog, also fails, and says to open it first.

## Settings

Set `ui.accessibility` in the Playwright config:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    ui: {
        accessibility: { failOn: 'critical' },
    },
});
```

| Setting     | What it does                                                                            | Default                       |
| ----------- | --------------------------------------------------------------------------------------- | ----------------------------- |
| `failOn`    | `'minor'`, `'moderate'`, `'serious'` or `'critical'`: that level and worse fail         | `'serious'`                   |
| `standards` | Which rules to check, such as `['wcag2a', 'wcag2aa']`                                   | WCAG 2.0 to 2.2, levels A, AA |
| `modes`     | [Other colours](#dark-mode-and-high-contrast) to check too: `'dark'`, `'high-contrast'` | None                          |
| `known`     | Problems that do not fail the check for now                                             | None                          |

`failOn: 'never'` only reports.

You can also give these settings elsewhere, and the two ways differ:
- `test.use({ accessibilityOptions })` **replaces** the whole value. Settings from your config are not
  kept
- An option passed to `check()` is **merged** over the config, for that check only. Its `known`
  entries are added to those of the config

## Dark Mode and High Contrast

Text that is easy to read on white is often too faint on black. If your site has other colours for people
who ask for them, check those as well:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    ui: {
        accessibility: { modes: ['dark', 'high-contrast'] },
    },
});
```

Each check then looks at the page as it is, and again in each mode. A problem that is there only in one
mode says so, as in `(color-contrast, serious) in dark mode`. One that is there anyway is listed once.

| Mode              | What the page is told                                           |
| ----------------- | --------------------------------------------------------------- |
| `'dark'`          | The visitor prefers a dark screen: `prefers-color-scheme: dark` |
| `'high-contrast'` | The visitor needs more contrast: `prefers-contrast: more`       |
- If your site has a button for dark mode instead, click it in your test and call `check()` again
- The colours that Windows itself sets in a contrast theme (`forced-colors`) are not checked, because axe
  does not see them

## Known Problems

List a problem that you cannot fix yet, so that the check still finds new ones. Each entry needs the
`rule`, which the failure message names, and a `reason`. With a `target`, which is a CSS selector,
only those elements and what is inside them are left out. Without it, the rule is ignored everywhere.

```ts
// tests/sale.spec.ts
import { test } from 'pw-booty-strap/pom';

test('the sale page is accessible', async ({ page, accessibility }) => {
    await page.goto('/sale');

    await accessibility.check(undefined, {
        known: [{ rule: 'color-contrast', target: '.promo', reason: 'Ticket 123' }],
    });
});
```

## Reports

Each check attaches `accessibility.json` to the test. It holds everything that was found, also what
did not fail the check.

Reports are often shared, so the result leaves out what can be private: the HTML of the elements, the
query of the page's address, and the values of attributes in selectors, as in `a[href$="…"]`. To see an
element, run the test with `--ui` and look for the selector's tag, class or id.

When a known problem that you passed to `check()` is gone, the test gets an annotation that tells you
to remove the entry. Entries in the config get no annotation, because they may be about another page.

## Generated Checks

[Generated UI tests](generated-ui-tests.md) include one accessibility check for each page. They use
the settings in your config, and you can set more for one page in `page-data.ts`. To leave them out, set
`ui: { accessibility: false }` in your config.

The generated tests of [small screens](generated-ui-tests.md#small-screens), the
[keyboard](generated-ui-tests.md#keyboard) and [forms](generated-ui-tests.md#forms) have the same tag,
`@accessibility`, but need no package and have their own settings.

## Limits

An automatic check finds only some problems, those that a program can see, such as missing labels and
weak contrast. A passing test does not mean that the page is accessible. Also try the page with a
keyboard only and with a screen reader.
