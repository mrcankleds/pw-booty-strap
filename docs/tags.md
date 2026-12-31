# Tags

A tag is a label such as `@smoke` that lets you run one group of tests. Generated tests have tags
already, and you can tag your own. [Back to the index](README.md).

**On this page:** [Purpose of Tags](#purpose-of-tags) · [Running by Tag](#running-by-tag) ·
[The Built-In Tags](#the-built-in-tags) · [Adding Your Own](#adding-your-own) ·
[Tagging Your Own Tests](#tagging-your-own-tests) ·
[Tags on Generated Tests](#tags-on-generated-tests) · [Projects by Tag](#projects-by-tag)

## Purpose of Tags

A tag answers the question "when would I run only these?". For example, only the quick tests, or only
the tests of the checkout. Folders and file names already say where a test lives.

Tags are never required.

## Running by Tag

```sh
npx playwright test --grep @smoke          # only tests with this tag
npx playwright test --grep-invert @slow    # every test without this tag
npx playwright test --project=api          # one project from your config
```

In PowerShell, put quotes around the tag: `--grep '@smoke'`.

## The Built-In Tags

Import them as `TAGS` from `pw-booty-strap`, or from your own [`tests/tags.ts`](#adding-your-own).
They are in groups. Type `TAGS.` and your editor lists the groups, then the tags in each one with what
they mean.

| Group           | What it says                         |
| --------------- | ------------------------------------ |
| `TAGS.layer`    | What a test goes through             |
| `TAGS.run`      | When to run it, and where it may run |
| `TAGS.crud`     | What it does with a record           |
| `TAGS.check`    | What it checks                       |
| `TAGS.security` | Whether a system resists misuse      |

### Tags Below Another Tag

Some tags are a narrower kind of another one. Their text says so: `@crud/create` is below `@crud`.
Running a tag also runs every tag below it:

```sh
npx playwright test --grep @crud           # every test that creates, reads, updates or deletes
npx playwright test --grep @crud/create    # only those that create
```

So give a test only the narrower tag. `TAGS.crud.any` is `@crud` itself, for a test that does several of
them.

### `TAGS.layer`

| Name  | Tag    | Meaning                                          | Generated tests that have it |
| ----- | ------ | ------------------------------------------------ | ---------------------------- |
| `api` | `@api` | Calls an API without a browser                   | Every API test               |
| `ui`  | `@ui`  | Uses a page in a browser                         | Every UI test                |
| `e2e` | `@e2e` | Follows a whole journey across pages and systems | None                         |

### `TAGS.run`

| Name         | Tag           | Meaning                                       | Generated tests that have it                  |
| ------------ | ------------- | --------------------------------------------- | --------------------------------------------- |
| `smoke`      | `@smoke`      | Quick, and shows whether the system works     | Those that open or list something             |
| `regression` | `@regression` | Part of the full run before a release         | None                                          |
| `slow`       | `@slow`       | Takes too long for a quick run                | None                                          |
| `quarantine` | `@quarantine` | Fails now and then, kept apart until repaired | None                                          |
| `noChanges`  | `@no-changes` | The test only sends requests that read        | Those that only read, except permission tests |

`@no-changes` is about what the test sends. A page can still save something by itself when a test
opens it.

### `TAGS.crud`

| Name     | Tag            | Meaning            | Generated tests that have it |
| -------- | -------------- | ------------------ | ---------------------------- |
| `any`    | `@crud`        | Any of those below | API tests, by the ones below |
| `create` | `@crud/create` | `POST`             | API tests, also refused ones |
| `read`   | `@crud/read`   | `GET`              | API tests, also refused ones |
| `update` | `@crud/update` | `PUT` and `PATCH`  | API tests, also refused ones |
| `delete` | `@crud/delete` | `DELETE`           | API tests, also refused ones |

To leave out the refused ones, add `--grep-invert @negative`.

### `TAGS.check`

| Name            | Tag              | Meaning                                    | Generated tests that have it                                                                                                                                                     |
| --------------- | ---------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `negative`      | `@negative`      | Something goes wrong on purpose            | Refused API requests, a page's failing API, an empty form, a page without a sign-in                                                                                              |
| `validation`    | `@validation`    | Values at a limit pass, broken ones do not | API tests                                                                                                                                                                        |
| `accessibility` | `@accessibility` | People with a disability can use it        | [Accessibility](accessibility.md), [small screen](generated-ui-tests.md#small-screens), [keyboard](generated-ui-tests.md#keyboard) and [form](generated-ui-tests.md#forms) tests |
| `visual`        | `@visual`        | It looks right, usually by screenshots     | None                                                                                                                                                                             |
| `performance`   | `@performance`   | It is fast enough                          | [Lighthouse](lighthouse.md) tests                                                                                                                                                |

### `TAGS.security`

| Name   | Tag              | Meaning                       | Generated tests that have it                  |
| ------ | ---------------- | ----------------------------- | --------------------------------------------- |
| `any`  | `@security`      | It resists misuse, in any way | API tests, by the one below                   |
| `auth` | `@security/auth` | Who may do what               | API tests without a sign-in, permission tests |

Every generated test also has `TAGS.generated`, which is `@generated`.

## Adding Your Own

Add your tags to the built-in ones with `defineTags`, in one file:

```ts
// tests/tags.ts
import { defineTags } from 'pw-booty-strap';

export const TAGS = defineTags({
    checkout: '@checkout',
    // A group. `any` is optional, and makes `--grep @payment` find the whole group.
    payment: { any: '@payment', card: '@payment/card', refund: '@payment/refund' },
});
```

A misspelt tag never fails. Its tests just never run. With one list, your editor completes the names
and the type checker finds mistakes. It also reports a tag in a group that its `any` would not find.

Each tag is `@` and one word. Useful tags name something that you would run by itself, such as a
feature or a team.

## Tagging Your Own Tests

```ts
// tests/checkout.spec.ts
import { test } from 'pw-booty-strap/pom';
import { TAGS } from './tags.js';

test('a basket can be paid for', { tag: [TAGS.layer.ui, TAGS.checkout] }, async ({ page }) => {
    await page.goto('/checkout');
});
```

Always write an array, also for one tag. The `eslint-plugin-playwright` linter accepts only an array
or a plain string, so `{ tag: TAGS.run.smoke }` is reported.

## Tags on Generated Tests

Do not edit generated files. Give your tags with `tags` instead: for an endpoint in
[`test-data.ts`](generated-tests.md#test-data), and for a page in
[`page-data.ts`](generated-ui-tests.md#your-settings).

```ts
// tests/api/example/test-data.ts
import type { TApiTestData } from 'pw-booty-strap/api';
// Also import TAGS from '../../tags.js'.

export const TEST_DATA: TApiTestData<'example'> = {
    '/orders': { tags: [TAGS.checkout] },
};
```

The change applies on the next test run. You do not need to generate again. Then
`npx playwright test --grep @checkout` runs generated and hand-written tests together.

## Projects by Tag

With [`browsers`](getting-started.md#environment-and-browsers) in your config, as in new projects, you
need nothing here: this package adds an `api`, `accessibility` and `lighthouse` project itself, for what
your config uses.

If you list `projects` yourself, choose the tests of each by tag with `withTag`. Here API tests run once,
without a browser. Every other test, also one without tags, runs in the browser.

```ts
// playwright.config.ts
import { devices } from '@playwright/test';
import { defineConfig, TAGS, withTag } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    projects: [
        { name: 'api', grep: withTag(TAGS.layer.api) },
        {
            name: 'chromium',
            grepInvert: withTag(TAGS.layer.api),
            use: { ...devices['Desktop Chrome'] },
        },
    ],
});
```

`withTag` matches whole tags and the tags below them: `withTag(TAGS.crud.any)` also finds
`@crud/create`. `--grep @api` on the command line also matches a longer tag such as `@api-shop`.
