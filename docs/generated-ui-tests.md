# Generated UI Tests

Get first tests for your pages, written from your page objects and run by Playwright with your own
tests. [Back to the index](README.md).

**On this page:** [Turn Them On](#turn-them-on) · [A Generated Test](#a-generated-test) ·
[What Is Tested](#what-is-tested) · [Your Settings](#your-settings) ·
[Pages Behind a Sign-In](#pages-behind-a-sign-in) · [Skipped Tests](#skipped-tests) ·
[Things to Know](#things-to-know)

## Turn Them On

The tests come from your [page objects](page-objects.md): the `definePage` classes that one file
exports by name. Nothing is guessed from your site. Tell the command where they are:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    use: { baseURL: 'http://localhost:3000' },
    ui: { pages: 'tests/pages/index.ts', fixtures: 'tests/fixtures.ts' },
});
```

| Setting         | What it is                              | Default                                     |
| --------------- | --------------------------------------- | ------------------------------------------- |
| `pages`         | The file that exports your page objects | `tests/pages/index.ts`                      |
| `fixtures`      | The file that exports your `test`       | The `test` of your APIs, or of this package |
| `accessibility` | Whether to write accessibility tests    | `true`                                      |
| `lighthouse`    | Whether to write Lighthouse tests       | `true` if `lighthouse` is installed         |
| `apiData`       | Whether to write tests that use the API | `true`                                      |

The accessibility tests need [`@axe-core/playwright`](accessibility.md#install-it), and the Lighthouse
tests need [`lighthouse`](lighthouse.md#install-it) and Chromium. If your config lists
APIs, run `npx pw-booty-strap generate-api` first. Then run:

```sh
npx pw-booty-strap generate-ui
```

The command opens your pages to see what is on them. So start your site first, or give your config a
`webServer`. It uses the first project that runs `@ui` tests. Choose another with `--project <name>`.
You get:

```text
tests/
├── pages/page-data.ts           yours: created once, never overwritten
└── generated/ui/
    └── CataloguePage.spec.ts    one file for each page object, written on every run
```

## A Generated Test

This one comes from the example shop's `CataloguePage.spec.ts`. It checks that the page says when its
products cannot be loaded:

<!-- prettier-ignore -->
```ts
import { TAGS } from 'pw-booty-strap';
import { PageTests } from 'pw-booty-strap/pom';
// The file also imports `test`, `CataloguePage`, `PAGE_DATA` and `DATA` from your project.

const PAGE = new PageTests('CataloguePage', CataloguePage, PAGE_DATA.CataloguePage);

test('CataloguePage says when its API fails', { tag: PAGE.tags(TAGS.check.negative, TAGS.run.noChanges) }, async ({ web, api }) => {
    const page = await PAGE.openWithFailingApi({ web, api });

    await PAGE.expectFailureShown(page);
});
```

## What Is Tested

| Test                                                     | What passes                                                                      | When it is written                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------- |
| `opens and shows its parts`                              | No redirect or error status, the parts are visible, and no error is thrown       | For every page object                          |
| `is accessible`                                          | The parts are visible and the [accessibility check](accessibility.md) passes     | For every page object                          |
| `has good Lighthouse scores on desktop`, and `on mobile` | The parts are visible and the [Lighthouse scores](lighthouse.md) are high enough | For every page object, with `lighthouse`       |
| `shows a new record of /products`                        | A record that the test creates is visible on the page                            | The endpoint can `GET` and `POST` its list     |
| `says when there is nothing to show`                     | With an empty list, the page says so and throws no error                         | The endpoint's `GET` answers a list of objects |
| `says when its API fails`                                | With every `GET` of the endpoint answering `500`, the page shows the message     | The endpoint has a `GET`                       |

The last three are only for a page object that names an `api` and an `endpoint`.

The new record test also needs the API's [`generateTests`](generated-tests.md), because it uses the
same values, and a list endpoint without a parameter such as `{id}`. It creates data, and
[clean-up](cleaning-up.md) deletes it. If the API cannot delete it, the test is skipped until you set
[`allowPermanent`](generated-tests.md#throwaway-environments).

For the empty list test, the page's request reaches your API, and the list in the answer is emptied on
its way to the page. Totals beside the list become `0`. Your API's data does not change. The part in
`whenEmpty` must be visible, and the part in `whenApiFails` must not, because an empty list is not a
failure.

## Your Settings

The first run writes `page-data.ts` beside your page objects, with what the command saw, such as the
parts that are hidden when a page opens. Read it: a part that is hidden because of a bug is listed
too. After that the file is yours. Your changes apply on the next test run, without generating again.
When a later run sees something new, it prints the lines to add.

To find `whenEmpty`, the command opens the page once more with an empty list. If the page had nothing
to show before that, it cannot tell, and prints that.

All settings are optional, for each page object:

| Setting         | What it gives                                                                     |
| --------------- | --------------------------------------------------------------------------------- |
| `hiddenAtFirst` | Parts that are not visible when the page opens, such as dialogs and messages      |
| `whenApiFails`  | The part that says the data could not be loaded                                   |
| `whenEmpty`     | The part that says there is nothing to show                                       |
| `findRecord`    | How to find a new record, if its unique text is not enough, such as by search     |
| `open`          | How to open the page, when its address is not enough or its class needs options   |
| `identity`      | Who opens the page, when it is not the default                                    |
| `accessibility` | [Settings for the check](accessibility.md#settings), or `false` to skip it        |
| `lighthouse`    | [Settings for the check](lighthouse.md#choose-your-checks), or `false` to skip it |
| `tags`          | [Your tags](tags.md), added to every test of the page                             |
| `skip`          | Tests to skip, as their full title and the reason                                 |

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
        skip: { 'CheckoutPage is accessible': 'Known bug 123' },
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

## Skipped Tests

A test that cannot run is skipped, not failed. The reason in the report says why, or what to add to
`page-data.ts`, such as `whenEmpty`, `whenApiFails` or `findRecord`. When the server builds the page,
the browser never asks for the endpoint, so the empty list and failing API tests are skipped. The
empty list test is also skipped when the answer has no list. `apiData: false` leaves out every test
that uses the API.

## Things to Know

- These are first tests. Journeys, such as a checkout, are still yours to write.
- Run the command again after you change a page object.
- Do not edit the generated files. Each run writes them again, and deletes the file of a page object
  that is gone. Put your choices in `page-data.ts`.
- Exclude `tests/generated/` from your linter.
