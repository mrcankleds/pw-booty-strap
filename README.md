# pw-booty-strap

<p align="center">
    <img src="https://mrcankleds.github.io/pw-booty-strap/img/logo.svg" alt="Maskman, a winking theatre mask who tips a red cowboy boot like a top hat" width="180" />
</p>

pw-booty-strap is a starter and toolkit for Playwright Test.

[![CI](https://github.com/mrcankleds/pw-booty-strap/actions/workflows/ci.yml/badge.svg)](https://github.com/mrcankleds/pw-booty-strap/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/pw-booty-strap)](https://www.npmjs.com/package/pw-booty-strap)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

```sh
npx pw-booty-strap my-tests
```

**[Read the documentation](https://mrcankleds.github.io/pw-booty-strap/)**

One command gives you a project with a passing test, and typed page objects, API clients and
sign-in when you want them.

This is an independent project, not affiliated with Microsoft or the Playwright team.

## Before and After

A test that adds a user through the API, then checks that the page lists it. In plain Playwright:

```ts
import { expect, test } from '@playwright/test';

test('a new user is listed', async ({ page, request }) => {
    const response = await request.post('/api/users', { data: { name: 'Ada' } });
    await expect(response).toBeOK();
    const ada = await response.json(); // untyped, and not checked against anything

    await page.goto('/admin/users');
    await expect(page.getByText(ada.name)).toBeVisible();

    await request.delete(`/api/users/${ada.id}`); // skipped when the test fails above
});
```

With this toolkit:

```ts
import { definePage } from 'pw-booty-strap/pom';
import { expect, test } from './api/index.js'; // generated from your OpenAPI document

class UsersPage extends definePage({ path: '/admin/users', api: 'users', endpoint: '/users' }) {}

test('a new user is listed', async ({ web, page }) => {
    const users = web.create(UsersPage);
    const ada = await users.api.post({ name: 'Ada' }); // typed, and the response is validated
    await users.goto();
    await expect(page.getByText(ada.name)).toBeVisible();
}); // with clean-up on, as in a new project, Ada is then deleted, even after a failure
```

## What You Get

- **A working start.** Config, strict TypeScript and an example test that passes offline.
- **Less repetitive code.** Describe what is on a page instead of writing constructors,
  and use ready-made components for dialogs, tables, date pickers and more.
- **API tests that check the contract.** Generate a typed client from your OpenAPI document, with
  every response validated.
- **API tests written for you.** Get tests for every endpoint from the same document.
- **Page objects drafted for you.** `draft /login` writes a first one from your running site, for you to
  edit.
- **UI tests written for you.** Get tests for your page objects, with checks of accessibility, speed
  and SEO.
- **Tests that tidy up.** What a test creates through your API is deleted afterwards, even when it fails.
- **Login handled for you.** Tokens are fetched, cached, refreshed and shared between workers.
- **Safe to try.** Existing files are never overwritten, and `--dry-run` shows the plan first.
- **Still plain Playwright.** You keep the standard test runner (`@playwright/test`), and the
  generated project is yours to edit.

## Quick Start

You need Node.js 22.18 or newer (see
[Supported Versions](docs/stability.md#supported-versions)).

```sh
npx pw-booty-strap my-tests --install

cd my-tests
npm test
```

You get a `playwright.config.ts`, a strict `tsconfig.json` and a passing example test. `--install`
installs the packages and downloads Chromium. Without it, the command prints those steps for you to run.

Prefer pnpm, Yarn (2 or newer) or Bun? Use `pnpm dlx`, `yarn dlx` or `bunx` in place of `npx`.

### Start with Your Own Site

Put in your site's address, and one of its pages in place of `/login`. If the site runs on your own
machine, start it first. If you have a `my-tests` folder already, choose another name.

```sh
npx pw-booty-strap my-tests --pom --url https://your-site.example --install

cd my-tests
npx pw-booty-strap draft /login
```

`draft` writes a page object for that page and prints an `export` line. Paste the line at the end of
`tests/pages/index.ts`. The names in the new file come from your page, so check that none is private
before you commit it. Then have the tests written, and run them:

```sh
npm run ui:generate
npm test
```

They check that the page opens, shows its parts and fits on a small screen, that its links work, and
its accessibility, speed and SEO. If one fails, it may have found something to improve on your page.

Next, [write a test yourself](docs/getting-started.md#write-a-test-of-your-own-site), or look up a
command in the [command reference](docs/getting-started.md#options).

## Is It for You?

This sets up the Playwright **Test** runner (`@playwright/test`), not the lower-level `playwright`
library. Playwright is great at driving browsers. A real test project also needs configuration, page
objects, API clients and login handling, and most teams write those from scratch every time.
`pw-booty-strap` gives you them ready-made, and you add only what you need.

`npm init playwright` is Playwright's own starter. It gives you a config and example tests in
TypeScript or JavaScript, can add a GitHub Actions workflow and can install the browsers. If that
is all you need, use it. This package starts in the same place and adds optional layers: typed page
objects with ready-made components, a typed API client generated from your OpenAPI document, and
token handling.

You can write your tests in TypeScript or [JavaScript](docs/existing-projects.md#javascript-projects).
The files that this package writes are TypeScript, which Playwright runs as they are. Your backend can
be in [any language](docs/backends.md).

Choose something else if:

- You want the lower-level `playwright` library, or component testing.
- You use Yarn Plug'n'Play, which is not supported.
- Your project has to stay on Zod 3 and you want API testing, which needs Zod 4. Without API testing,
  see [Troubleshooting](docs/troubleshooting.md) for a setting that npm needs.
- You need a stable 1.x API. This package is pre-1.0.

It does not write a CI workflow. It installs packages and browsers only if you add
[`--install`](docs/getting-started.md#install-everything-at-once). For what is not covered, see
[Limits](docs/stability.md#limits).

## Add What You Need

There are three layers. Each is optional:

| Layer          | Flag     | Import from           | What you get                             |
| -------------- | -------- | --------------------- | ---------------------------------------- |
| Page objects   | `--pom`  | `pw-booty-strap/pom`  | Typed pages, components and UI tests     |
| API testing    | `--api`  | `pw-booty-strap/api`  | A typed client with responses validated  |
| Authentication | `--auth` | `pw-booty-strap/auth` | Tokens cached and shared between workers |

Use one, or all three:

```sh
npx pw-booty-strap my-tests --pom --api --auth
```

With `--pom` and `--api` together, `npm run generate` writes the API client and then the UI tests.

In a project that already has a `package.json`, add the ones you want with
`pw-booty-strap add pom api auth`: see [Existing Projects](docs/existing-projects.md).

### Page Objects: `--pom`

Describe what is on a page, area by area, and use it by name:

```ts
import { test } from '@playwright/test';
import { button, definePage, textInput } from 'pw-booty-strap/pom';

class LoginPage extends definePage({
    path: '/login', // relative to `use.baseURL` in your config
    sections: {
        form: { email: textInput('Email'), submit: button('Sign in') },
    },
}) {}

test('sign in', async ({ page }) => {
    const login = await new LoginPage(page).goto();
    await login.form.email.fill('ada@example.com');
    await login.form.submit.click();
});
```

The starter adds a `ui:generate` script, which writes tests for your page objects to
`tests/generated/ui/`. They also check [accessibility](docs/accessibility.md), and
speed and SEO with [Lighthouse](docs/lighthouse.md). Turn each check on or off in
`playwright.config.ts`:

```sh
npm run ui:generate
```

Read more in [Page Objects](docs/page-objects.md), the
[Component Library](docs/components.md) and [Generated UI Tests](docs/generated-ui-tests.md).

### API Testing: `--api`

Call your API by endpoint or by operation, with your editor completing both from the schema. A
response that breaks the schema fails the test. The starter adds an `api:generate` script, which
writes the client to `tests/api/`:

```sh
npm run api:generate
```

```ts
import { expect, test } from './api/index.js'; // generated from your OpenAPI document

test('the API is healthy', async ({ api }) => {
    // The example schema puts the API at http://127.0.0.1:3000, so one must be running there.
    const status = await api.example.endpoint('/status').get();
    expect(status.ok).toBe(true);
});
```

List your own APIs, as many as you have, in `playwright.config.ts`:

```ts
import { defineConfig } from 'pw-booty-strap'; // Playwright's, plus `api` and `ui`

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'https://shop.example.com/openapi.json' },
        delivery: { schema: 'docs/api-schema/delivery.yaml' },
    },
});
```

`generate-api` runs on Node 22.18 or newer, and on Bun. It needs the `@hey-api/*` generator
packages, which are optional: `--api` adds them to the new project, and `add api` lists them in the
install command that it prints.

A page can name the endpoint that its data comes from, as `UsersPage` does in
[Before and After](#before-and-after). `users.api` then also reads, replaces and deletes
(`get(ada.id)`, `put(ada.id, body)`, `delete(ada.id)`) when the schema declares those methods, and
`filterBy({ name: 'Ada' })` finds records by their fields. Tests without a page use
`api.users.endpoint('/users')`.

Read more in [API Testing](docs/api-testing.md).

### Authentication: `--auth`

Say who calls the API and who is signed in to the browser. Tokens and logins are taken care of:

```ts
test.use({ identity: { api: 'admin', ui: 'shopper' } });
```

Set a default for each, and most tests need no such line. A test can call several APIs, and a user
can have a separate token for each one.

OAuth 2, JWT, basic auth, custom login endpoints and UI login are covered. Read more in
[Authentication](docs/authentication.md).

## See It in Use

The [examples guide](docs/examples.md) is a test project for an online shop and the company that
delivers its parcels. It has two sites and two APIs, and covers signing in, searching, a basket and
checkout. One page is about [identities and API tests](docs/examples-api.md). In a clone of the repository, run it with `bun run test:examples` (needs Chromium).

## Read More

The documentation site is at
[mrcankleds.github.io/pw-booty-strap](https://mrcankleds.github.io/pw-booty-strap/), with
the API reference for every exported class, function and type. The same guides are in the
[documentation index](docs/README.md):

- **Start:** [Get Started](docs/getting-started.md), [Existing Projects](docs/existing-projects.md),
  [Examples](docs/examples.md), [Identities and API Tests](docs/examples-api.md).
- **Page objects:** [Page Objects](docs/page-objects.md), [Component Library](docs/components.md),
  [Accessibility](docs/accessibility.md), [Lighthouse](docs/lighthouse.md), [Generated UI Tests](docs/generated-ui-tests.md).
- **API:** [API Testing](docs/api-testing.md), [Backends](docs/backends.md),
  [Generated Tests](docs/generated-tests.md), [Cleaning Up](docs/cleaning-up.md).
- **Sign-in:** [Authentication](docs/authentication.md).
- **Running:** [Tags](docs/tags.md), [CI and Debugging](docs/ci-and-debugging.md),
  [Troubleshooting](docs/troubleshooting.md).
- **Reference:** [Versions and Stability](docs/stability.md),
  [Changelog](https://github.com/mrcankleds/pw-booty-strap/blob/main/CHANGELOG.md).

## Contributing

See [CONTRIBUTING.md](https://github.com/mrcankleds/pw-booty-strap/blob/main/CONTRIBUTING.md)
for setup, quality checks and the project layout. To report a security problem, follow the
[security policy](https://github.com/mrcankleds/pw-booty-strap/blob/main/SECURITY.md).
