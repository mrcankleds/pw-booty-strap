# Lighthouse

Check how fast your pages load, whether they follow good practice, and whether search engines and AI
agents can read them. The checks run [Lighthouse](https://github.com/GoogleChrome/lighthouse) inside
your tests. [Back to the index](README.md).

**On this page:** [Installation](#installation) · [Choose Your Checks](#choose-your-checks) ·
[A First Check](#a-first-check) · [Generated Checks](#generated-checks) ·
[Reports](#reports) · [Notes](#notes)

## Installation

The checks need one more package, and Chromium. Projects created with `--pom` have the package already,
unless they leave out Chromium.

```sh
npm install --save-dev lighthouse
```

It is optional. The package itself asks for at least Node 22.19. On Node 22.18, Yarn 1 refuses to
install it.

## Choose Your Checks

Every check is on by default. Set `ui.lighthouse` to choose the scores for each device:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    ui: {
        lighthouse: {
            desktop: { performance: 70, seo: false },
            mobile: { performance: 40, seo: false },
        },
    },
});
```

Here a page needs 70 for speed on a computer and 40 on a phone, and SEO is not checked.

Two settings choose the device. Each is `true`, `false`, or the scores that only count there:

| Setting   | Where pages are checked                                   | Default |
| --------- | --------------------------------------------------------- | ------- |
| `desktop` | On a computer                                             | `true`  |
| `mobile`  | On a small screen, with a slower connection and processor | `true`  |

Each device accepts the same five scores:

| Setting           | What it checks                                            | Lowest score that passes |
| ----------------- | --------------------------------------------------------- | ------------------------ |
| `performance`     | How fast the page loads                                   | 50                       |
| `accessibility`   | Whether people with a disability can use the page         | None: it only reports    |
| `bestPractices`   | Good practice, such as HTTPS and no errors in the console | 80                       |
| `seo`             | Whether search engines can find and read the page         | 80                       |
| `agenticBrowsing` | Whether AI agents can read and use the page               | None: it only reports    |

Use a whole number from 1 to 100 as the passing threshold, `'report'` to show the score without
failing, or `false` to omit it. Leave a score out to keep its default.
A later version may change the defaults. To keep them, copy the scores from
[Every Check in One Config](generated-ui-tests.md#every-check-in-one-config).
Set `fullReport: true` beside `desktop` and `mobile` to [attach the report](#reports).

Changes apply on the next test run. There is no need to generate tests again. The titles of generated
tests name the scores that they need, such as `… on desktop (performance 70, best practices 80)`. They
leave them out if your projects have different scores, or if a config uses Playwright's own `defineConfig`.

You can also give these settings elsewhere, and the two ways differ:
- `test.use({ lighthouseOptions })` **replaces** the whole value. Settings from your config are not kept
- An option passed to `check()`, or set for a page in `page-data.ts`, is **merged** over the config. It also wins
  for the device it names

Two checks only report their score, unless you give them a number:
- `accessibility`, because the [accessibility checks](accessibility.md) test more rules, also work in Firefox
  and WebKit, and name each element;
- `agenticBrowsing`, because Lighthouse still changes what it looks at. It measures the share of its
  checks that pass, so one failure out of two drops the score to 50

## A First Check

The `lighthouse` fixture comes with the `test` of `pw-booty-strap/pom`, and with the generated `test` of
your APIs. Open a page, then check it:

```ts
// tests/home-speed.spec.ts
import { TAGS } from 'pw-booty-strap';
import { test } from 'pw-booty-strap/pom';

test(
    'the home page loads fast',
    { tag: [TAGS.check.performance] },
    async ({ page, lighthouse }) => {
        await page.goto('/');

        await lighthouse.check({ desktop: { performance: 80 } });
    },
);
```

A check fails with each score that is too low, and what lowers it the most.

Your own checks use one device: a phone in a project with `isMobile: true`, and otherwise a computer. To
choose, name it after the settings:

```ts
await lighthouse.check({ mobile: { performance: 60 } }, 'mobile');
```

If your settings turn that device off, the test is skipped.

## Generated Checks

[Generated UI tests](generated-ui-tests.md) include two Lighthouse checks for each page object, one on
desktop and one on mobile, once `lighthouse` is installed. To run only one, set `mobile: false` or
`desktop: false` in [`ui.lighthouse`](#choose-your-checks). To leave both out, set
`ui: { lighthouse: false }` in your config and run `npx pw-booty-strap generate-ui` again.

For one page, use `page-data.ts`. It takes the same settings, or `false` to skip the test:

```ts
// tests/pages/page-data.ts
import type { TPageData } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
// Also import the type of `test` from your fixtures.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    // Search engines never see this page, and it is only used on a computer.
    AccountPage: { lighthouse: { desktop: { seo: false }, mobile: false } },
};
```

## Reports

Each check adds a line to the test with every score and the lowest that passes, also when it passes:

```text
lighthouse: mobile: Performance 62 (at least 40), Accessibility 100, Best Practices 96 (at least 80)
```

It also attaches `lighthouse.json`. It holds the device, the scores, and what lowers them.
The query of the page's address is left out, because it can be private.

With `fullReport: true`, Lighthouse's own report is attached too, as `lighthouse.html`. It shows a picture
of the page and every address that it loads. Do not share it if those are private.

## Notes

- **Lighthouse opens the address again, in a browser of its own.** It has the cookies and local storage of
  your test, so pages behind a sign-in work. It does not see what your test clicked, typed or mocked
- **Only Chromium.** In Firefox and WebKit, a test that uses `lighthouse` is skipped
- **Run them in one project.** The generated tests check both devices themselves, whatever the project
  tests. A second project for phones would check everything twice
- **Phones score lower on speed.** Lighthouse slows the connection and the processor down, as on an average
  phone. Give phones a limit of their own, such as `mobile: { performance: 40 }`
- **Speed changes from run to run.** It depends on the computer and on what else is running. Set
  `performance` a little below what you usually get
- **Time.** A check takes a few seconds or more, so run these tests once and not in every browser. New
  projects have a `lighthouse` project for that. See [Tags](tags.md)
- **A development server is slower than your real site.** Check a production build for a fair score
