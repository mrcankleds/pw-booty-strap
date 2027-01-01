# Generated UI Tests

Get first tests for your pages, written from your page objects and run by Playwright with your own
tests. [Back to the index](README.md).

**On this page:** [Setup](#setup) · [A Generated Test](#a-generated-test) ·
[Test Coverage](#test-coverage) · [Supported Classes](#supported-classes) ·
[Small Screens](#small-screens) · [Keyboard](#keyboard) · [Forms](#forms) · [Links and Images](#links-and-images) ·
[Pages Without a Typed API](#pages-without-a-typed-api) · [Your Settings](#your-settings) ·
[Pages Behind a Sign-In](#pages-behind-a-sign-in) ·
[Pages That Need a Sign-In](#pages-that-need-a-sign-in) · [Skipped Tests](#skipped-tests) ·
[Notes](#notes)

## Setup

The tests come from your [page objects](page-objects.md): classes that your files export by name.
They can be made with `definePage`, extend `BasePage`, or be [your own](#supported-classes). If you
have none yet, [`draft`](page-objects.md#draft-a-page-from-your-site) writes a first one from a running
page. Tell the command where they are:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    use: { baseURL: 'http://localhost:3000' },
    ui: { pages: 'tests/pages/*.page.ts', fixtures: 'tests/fixtures.ts' },
});
```

| Setting         | What it is                                                                               | Default                                     |
| --------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------- |
| `pages`         | [Where your page objects are](#page-object-files)                                        | `tests/pages/index.ts`                      |
| `fixtures`      | The file that exports your `test`                                                        | The `test` of your APIs, or of this package |
| `accessibility` | Whether to write accessibility tests, or [their settings](accessibility.md#settings)     | `true`                                      |
| `lighthouse`    | Whether to write Lighthouse tests, or [their settings](lighthouse.md#choose-your-checks) | `true` if `lighthouse` is installed         |
| `smallScreens`  | Whether to write tests of [small screens](#small-screens), or `{ width: … }`             | `true`                                      |
| `keyboard`      | Whether to write tests of the [keyboard](#keyboard)                                      | `true`                                      |
| `links`         | Whether to test [links and images](#links-and-images), or `{ ignore: […] }`              | `true`                                      |
| `signIn`        | Whether to test [pages that need a sign-in](#pages-that-need-a-sign-in)                  | `true`                                      |
| `apiData`       | Whether to write tests that use the API                                                  | `true`                                      |
| `words`         | What your site [calls its buttons](components.md#sites-that-are-not-in-english)          | English names                               |

The accessibility tests need [`@axe-core/playwright`](accessibility.md#installation), and the Lighthouse
tests need [`lighthouse`](lighthouse.md#installation) and Chromium. Then run:

```sh
npx pw-booty-strap generate-ui
```

### Every Check in One Config

A new project has the short form of this. Copy the lines that you want to change. The scores are the
defaults, which a later version may change: write them out to keep them as they are.

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    ui: {
        pages: 'tests/pages/*.page.ts',
        accessibility: true, // the problems that axe can find
        lighthouse: {
            desktop: {
                performance: 50,
                accessibility: 'report',
                bestPractices: 80,
                seo: 80,
                agenticBrowsing: 'report',
            },
            mobile: {
                performance: 50,
                accessibility: 'report',
                bestPractices: 80,
                seo: 80,
                agenticBrowsing: 'report',
            },
        },
        smallScreens: true, // no scrolling sideways at 320 pixels wide
        keyboard: true, // every part can be reached with the Tab key
        links: true, // links and images work, which sends a request to each address
        signIn: true, // pages that need a sign-in stay closed without one
        apiData: true, // what a page shows of its API, also when that fails
    },
});
```

Set a line to `false` to leave out that kind of test, then run `generate-ui` again.

### Page Object Files

`pages` takes one of two things:
- **A pattern**, such as `tests/pages/*.page.ts`. The command finds the files, and writes the `index.ts`
  beside them that exports every page object. Do not edit that file: it is written again on each run.
  Use `tests/pages/**/*.page.ts` for files in folders as well. The `*` goes in the file name. Give each
  page object a name of its own: if two files export the same one, the command stops and names both
- **A file**, such as `tests/pages/index.ts`, in which you export each page object yourself

To change from a file to a pattern, delete your `index.ts` first. The command never replaces one that
you wrote. Your tests can go on importing from it.

### Running the Command

If your config lists APIs, run `npx pw-booty-strap generate` instead: it writes the API client first.

The command opens your pages to see what is on them. Start your site first, or give your config a
`webServer`. It uses the first project that runs `@ui` tests. If you use
[`defineEnv` browser lists](getting-started.md#environment-and-browsers), it takes that project from
the default selection. Choose a different project with `--project <name>`.

Generate again after adding or removing a test kind. Settings inside a kind, such as the small-screen
width, apply on the next run.

You get:

```text
tests/
├── pages/page-data.ts           yours: created once, never overwritten
└── generated/ui/
    ├── CataloguePage.spec.ts    one file for each page object, written on every run
    └── links-and-images.spec.ts one for all of them
```

## A Generated Test

This one comes from the example shop's `CataloguePage.spec.ts`. It checks that the page says when its
products cannot be loaded:

```ts
import { TAGS } from 'pw-booty-strap';
import { PageTests } from 'pw-booty-strap/pom';
// The file also imports `test`, `CataloguePage`, `PAGE_DATA` and `DATA` from your project.

const PAGE = new PageTests('CataloguePage', CataloguePage, PAGE_DATA.CataloguePage);

test.describe('CataloguePage', { tag: PAGE.tags() }, () => {
    test('shows a message when its API fails', { tag: [TAGS.check.negative, TAGS.run.noChanges] }, async ({ web, api }) => {
        const page = await PAGE.openWithFailingApi({ web, api });

        await PAGE.expectFailureShown(page);
    });
});
```

A report shows it as `CataloguePage › shows a message when its API fails`. The file lists none of the page's
parts: each test reads them from your page object, so a new part is checked without generating again.

## Test Coverage

| Test                                                              | What passes                                                                                    | When it is written                             |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `opens and shows its parts`                                       | No redirect or error status, the parts are visible, and no error is thrown                     | For every page object                          |
| `has no accessibility problems`                                   | The parts are visible and the [accessibility check](accessibility.md) passes                   | For every page object                          |
| `fits on a small screen`                                          | The page does not scroll sideways when it is [320 pixels wide](#small-screens)                 | For every page object                          |
| `can be used with only a keyboard`                                | The Tab key reaches every part that is a control, and [never gets stuck](#keyboard)            | For every page object                          |
| `names the missing fields when its form is empty`                 | Each required field [says that it is missing](#forms), also to a screen reader                 | `page-data.ts` says how to send the form       |
| `needs a sign-in`                                                 | Without a sign-in, the page stays closed, or [hides some parts](#pages-that-need-a-sign-in)    | The page differs without your saved login      |
| `meets its minimum Lighthouse scores on desktop`, and `on mobile` | The parts are visible and no [Lighthouse score](lighthouse.md) is lower than your settings say | For every page object, with `lighthouse`       |
| `shows a new record of /products`                                 | A record that the test creates is visible on the page                                          | The endpoint can `GET` and `POST` its list     |
| `shows a message when its list is empty`                          | With an empty list, the page says so and throws no error                                       | The endpoint's `GET` answers a list of objects |
| `shows a message when its API fails`                              | With every `GET` of the endpoint answering `500`, the page shows the message                   | The endpoint has a `GET`                       |
| `Links and images work`                                           | Every link and image of your site [leads somewhere](#links-and-images)                         | Once, for all page objects                     |

Two titles end with the numbers that the page has to meet, so that a report says what it was held to:

```text
CataloguePage › fits on a small screen (320 pixels wide)
CataloguePage › meets its minimum Lighthouse scores on desktop (performance 50, best practices 80, SEO 80)
```

The last three with a page's name are for a page object that names an `api` and an `endpoint`. The last two also work
[without a typed API](#pages-without-a-typed-api).

The new record test also needs the API's [`generateTests`](generated-tests.md), because it uses the
same values, and a list endpoint without a parameter such as `{id}`. It creates data, and
[clean-up](cleaning-up.md) deletes it. If the API cannot delete it, the test is skipped until you set
[`allowPermanent`](generated-tests.md#throwaway-environments).

For the empty list test, the page's request reaches your API, and the list in the answer is emptied on
its way to the page. Totals beside the list become `0`. Your API's data does not change. The part in
`whenEmpty` must be visible, and the part in `whenApiFails` must not, because an empty list is not a
failure.

## Supported Classes

| Your class              | How its page is opened                                                 | Its parts                                     |
| ----------------------- | ---------------------------------------------------------------------- | --------------------------------------------- |
| Made by `definePage`    | `goto()`                                                               | Its sections                                  |
| Extends `BasePage`      | `goto()`                                                               | Its fields that hold a locator or a component |
| Your own, with a `page` | `goto()` if that takes no arguments, or else the address in its `path` | The same                                      |

This class works as it is:

```ts
// tests/pages/GuidePage.ts
import type { Locator, Page } from '@playwright/test';

export class GuidePage {
    readonly page: Page;
    readonly heading: Locator;

    constructor(page: Page) {
        this.page = page;
        this.heading = page.getByRole('heading', { level: 1 });
    }

    async goto() {
        await this.page.goto('/guide');
    }
}
```

- Fields marked `private` or `protected` are parts too. Getters, methods and `#private` fields are not
- Components and base classes get no tests. To leave out a page, do not export it from that file
- Only a `definePage` class can name an `endpoint`. For any other, say where its data comes from:
  see [Pages Without a Typed API](#pages-without-a-typed-api)

A class with neither a `path` nor such a `goto()`, or that needs more than a `page`, needs `open` in
[`page-data.ts`](#your-settings). The command names each one:

```ts
// tests/pages/page-data.ts
import type { TPageData, test } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
import { UserPage } from './index.js';
// If your project has its own `test`, import that type from your fixtures instead.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    UserPage: {
        open: async ({ web }) => {
            await web.page.goto('/users/1');
            return new UserPage(web.page, { name: 'Ada' });
        },
    },
};
```

## Small Screens

This test opens each page, makes the screen 320 pixels wide and checks that the page does not scroll
sideways. 320 is the width of a small phone, and of a laptop for somebody who zooms in to 400%.
[WCAG 1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) asks for it. Lighthouse does not
check this, and its phone is 412 pixels wide.

A failure names up to three elements, the widest first:

```text
CheckoutPage should not scroll sideways on a screen of 320 pixels wide. Let its content wrap, or scroll in a box of its own.
+   "table#prices.wide sticks out by 180 pixels",
```

- A table, a map or code may be wider if it scrolls in a box of its own, such as a `div` with
  `overflow-x: auto`
- What a page cuts off with `overflow-x: hidden` does not count
- The test has the tag `@accessibility`, so it runs in the same one browser as those tests
- Set `ui: { smallScreens: { width: 375 } }` to change the width on the next run. A wider screen can
  miss problems that WCAG 1.4.10 asks the test to find
- To leave it out for one page, set `smallScreens: false` in [`page-data.ts`](#your-settings). For all
  pages, set `ui: { smallScreens: false }` in your config and run `generate-ui` again

## Keyboard

Some people cannot use a mouse. This test opens each page, presses Tab until the focus comes round again,
and checks two things that WCAG asks for ([2.1.1](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html)
and [2.1.2](https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html)):
- Tab reaches every part of your page object that is a control, such as a button, link or field
- The focus never gets stuck on an element

```text
The Tab key should reach these parts of CheckoutPage. …
+   "basket.remove",
```

The usual cause is a `div` or a link without `href` that only listens for clicks. Use a `button`.
- Parts that are hidden or disabled do not count, and neither do texts and whole components
- Tabs, menus and radio buttons take one stop for the group. The arrow keys do the rest, which this test
  does not try
- It presses only Tab, so it does not check that Enter works, or that the focus can be seen
- It has the tag `@accessibility`. In WebKit it is skipped, because there, as in Safari, Tab leaves out
  links
- If the keyboard has another way to do the same, leave the part out in
  [`page-data.ts`](#your-settings): `keyboard: { ignore: ['search.clear'] }`. To leave out the page, set
  `keyboard: false`. For all pages, set `ui: { keyboard: false }` in your config and run `generate-ui` again

## Forms

This test sends a form while it is empty, and checks that each required field says that it is missing. The
other tests only look at your pages, but this one **presses a button**. So a page has it only if you ask,
and it should run in a test environment. If your site accepts the empty form, whatever it does next
really happens.

Say in `page-data.ts` which part sends the form, and which fields must be filled in:

```ts
// tests/pages/page-data.ts
import type { TPageData } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
// Also import the type of `test` from your fixtures.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    LoginPage: { form: { submit: 'form.submit', required: ['form.email', 'form.password'] } },
};
```

Then run `generate-ui` again. A failure names the fields:

```text
CheckoutPage should name each missing field when its form is empty. …
+   "form.postcode has no message of its own",
```

The message must belong to its field, so that a screen reader reads them together. WCAG asks for that
([1.3.1](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html) and
[3.3.1](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html)). Any of these will do:
- The browser's own message, for a field with `required` in a form without `novalidate`
- A visible text that appears in an element that the field names in `aria-describedby`
- The same with `aria-errormessage`, if the field also gets `aria-invalid="true"`
- A visible text that appears in the label of the field

A message that is only beside the field does not count. The usual repair is one attribute:

```html
<input id="postcode" aria-describedby="postcode-error" />
<p id="postcode-error">Enter your postcode</p>
```

- Text that is filled in already is removed first. Checkboxes and lists stay as they are
- It fails if the button is disabled while the form is empty, because then nothing says what is missing
- It does not read the message, so check yourself that it is clear
- A page has one such test. For a form that opens later, such as one in a dialog, open it with
  [`open`](#your-settings)
- It has the tags `@accessibility` and `@negative`, but not `@no-changes`

## Links and Images

One test opens all your page objects, collects their links and images, and asks your site for each
address once. A failure names the page, the address and the text of the link:

```text
CataloguePage (and 2 more) links to /offers (Old offers), which answers 404
CataloguePage shows /cup.png (A blue cup), which answers 404
```

- `404`, `410`, and `500` and above fail. `401` and `403` are fine, because the address exists
- It only reads, and asks as somebody who is **not signed in**. So a link that signs out or deletes
  something does nothing, unless your site lets strangers do that
- Only your own site is checked. Links to other sites and to a place on a page (`#team`) are left out
- It checks at most 200 addresses, and notes in the report how many it left out
- Pages that [somebody else opens](#pages-behind-a-sign-in) get a test of their own, such as
  `Links and images work for courier`
- It has no tag for one browser, so it runs in each browser that runs your other `@ui` tests

**Single-page apps:** many servers answer every address with the same page, also one that does not
exist. Links cannot be checked there, so only the images are. A site that sends every stranger to its
sign-in page has the same problem. The report says so, and the test is skipped if there are no images.

Some sites answer `404` to a stranger for a page that needs a sign-in. List such a path, or any other to
leave alone, in your config. The change applies on the next run. A `*` stands for any text:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    ui: { links: { ignore: ['/admin/*', '/old-offers'] } },
});
```

To leave out one page, set `links: false` for it in [`page-data.ts`](#your-settings). To leave out the
test, set `ui: { links: false }`.

## Pages Without a Typed API

Any page can have the tests for an empty list and a failing API. Say which address it asks for its data:

```ts
// tests/pages/page-data.ts
import type { TPageData } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
// Also import the type of `test` from your fixtures.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    ShopPage: { dataFrom: '/api/products' },
};
```

Then run `generate-ui` again. It opens the page with an empty list and with a failing API, and prints
the parts that appeared, for you to add as `whenEmpty` and `whenApiFails`.
- To find the address, open the network tab of your browser. The page must ask for it with a `GET`
- Only the path counts, not the host or the query. A `{name}` stands for any value: `/api/shops/{id}`
- The empty list test needs an answer that is a list, or has exactly one list in it, such as
  `{ "data": […], "total": 2 }`. Otherwise only the failing API test is written, and the command says so
- If the page object also names an `endpoint`, `dataFrom` is used for these two tests. That helps when
  the browser asks another address than your API's own

## Your Settings

The first run writes `page-data.ts` beside your page objects, with what the command saw, such as the
parts that are hidden when a page opens. Read it: a part that is hidden because of a bug is listed
too. After that the file is yours. Your changes apply on the next test run, without generating again.
When a later run sees something new, it prints the lines to add.

To find `whenEmpty`, the command opens the page once more with an empty list. If the page had nothing
to show before that, it cannot tell, and prints that.

All settings are optional, for each page object:

| Setting         | What it gives                                                                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `hiddenAtFirst` | Parts that are not visible when the page opens, such as dialogs and messages                                    |
| `dataFrom`      | Where the page gets its data, if it has [no typed API](#pages-without-a-typed-api)                              |
| `whenApiFails`  | The part that says the data could not be loaded                                                                 |
| `whenEmpty`     | The part that says there is nothing to show                                                                     |
| `findRecord`    | How to find a new record, if its unique text is not enough, such as by search                                   |
| `open`          | How to open the page, when its address is not enough or its class needs options                                 |
| `identity`      | Who opens the page, when it is not the default                                                                  |
| `accessibility` | [Settings for the check](accessibility.md#settings), or `false` to skip it                                      |
| `lighthouse`    | [Settings for the check](lighthouse.md#choose-your-checks), or `false` to skip it                               |
| `smallScreens`  | `false` to skip the test of a [small screen](#small-screens)                                                    |
| `keyboard`      | `false` to skip the [keyboard](#keyboard) test, or `{ ignore: […] }` with parts that need no Tab                |
| `form`          | [How to send the form](#forms), and which fields are required. Without it, the form is not tested               |
| `links`         | `false` to leave out the page's [links and images](#links-and-images)                                           |
| `needsSignIn`   | What a stranger must not see: `true`, or [a list of parts](#pages-that-need-a-sign-in)                          |
| `tags`          | [Your tags](tags.md), added to every test of the page                                                           |
| `skip`          | Tests to skip, as their title without the numbers in brackets, and the reason. Your editor completes the titles |

```ts
// tests/pages/page-data.ts
import type { TPageData } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
// Also import the type of `test` from your fixtures, and `TAGS` from '../tags.js'.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    CataloguePage: {
        hiddenAtFirst: ['catalogue.noMatches', 'catalogue.loadError', 'basket'],
        whenApiFails: 'catalogue.loadError',
        whenEmpty: 'catalogue.noMatches',
    },
    CheckoutPage: {
        hiddenAtFirst: ['confirmation'],
        tags: [TAGS.checkout],
        skip: { 'has no accessibility problems': 'Known bug 123' },
    },
};
```

## Pages Behind a Sign-In

The tests never sign in themselves. They use the saved login of `defaultUiIdentity`, so there is one
sign-in for each identity, however many tests use it. For a page that belongs to somebody else, say
who opens it:

```ts
// tests/pages/page-data.ts
import type { TPageData } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
// Also import the type of `test` from your fixtures.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    ParcelsPage: { identity: { ui: 'courier' } },
};
```

Without identities, the `storageState` in your config is used. See
[Authentication](authentication.md) to set up either one.

## Pages That Need a Sign-In

If your project has a saved login, `generate-ui` opens each page once more without it, and compares the
parts of your page object. It does not look for a login form, address or button, so it does not matter how
your site signs people in.

| What somebody without a sign-in sees                        | What you get                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------ |
| Another page, a `401`, `403` or `404`, or none of the parts | One test that the page stays closed                                |
| The page without some of its parts                          | One test that those parts stay hidden                              |
| The same parts                                              | No test. The command names the page, in case it is open by mistake |

What it finds goes in `page-data.ts`, for you to check and change. If that file exists already, the
command prints the lines to add, and the test is skipped until you do:

```ts
// tests/pages/page-data.ts
import type { TPageData } from 'pw-booty-strap/pom';
import type * as pages from './index.js';
// Also import the type of `test` from your fixtures.

export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    // The whole page is closed.
    CheckoutPage: { needsSignIn: true },
    // Everybody may see the page, but not these parts.
    CataloguePage: { needsSignIn: ['header.greeting'] },
    // The page is meant for everybody. The command stops naming it.
    LoginPage: { needsSignIn: false },
};
```

- Each page has at most one such test
- The page must be closed when it opens. The tests do not check what your API gives to strangers: for
  that, see [the generated API tests](generated-tests.md)
- It uses a second browser window without the saved login. What your fixtures add to `page`, such as
  mocks, does not count there. The rest of your config does, such as `httpCredentials`
- A login that your tests type in themselves is not a saved login, so nothing is compared. Neither is one
  that your site keeps in `sessionStorage`, which Playwright does not save
- Your site may answer `500` without a sign-in. That is not a refusal: the command says so, and the test
  fails

To leave these tests out, set `ui: { signIn: false }` in your config and run `generate-ui` again.

## Skipped Tests

A test that cannot run is skipped, not failed. The reason in the report says why, or what to add to
`page-data.ts`, such as `whenEmpty`, `whenApiFails` or `findRecord`. When the server builds the page,
the browser never asks for the data, so the empty list and failing API tests are skipped. The empty
list test is also skipped when the answer has no list. `apiData: false` leaves out every test
that uses the API.

## Notes

- These are first tests. Journeys, such as a checkout, are still yours to write
- Run the command again after you change a page object
- Do not edit the generated files. Each run writes them again, and deletes the file of a page object
  that is gone. Put your choices in `page-data.ts`
- Exclude `tests/generated/` from your linter
