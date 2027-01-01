<div align="center">

<img src="https://mrcankleds.github.io/pw-booty-strap/img/logo.svg" alt="Maskman, a winking theatre mask who tips a red cowboy boot like a top hat" width="200" />

# pw-booty-strap

**Kick-start your Playwright tests.**

One command gives you a project with a passing test.<br />
Add typed page objects, API tests and sign-in when you want them.

[![CI](https://github.com/mrcankleds/pw-booty-strap/actions/workflows/ci.yml/badge.svg)](https://github.com/mrcankleds/pw-booty-strap/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/pw-booty-strap)](https://www.npmjs.com/package/pw-booty-strap)
[![Node.js version](https://img.shields.io/node/v/pw-booty-strap)](docs/stability.md#supported-versions)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

[Documentation](https://mrcankleds.github.io/pw-booty-strap/) ·
[Get Started](docs/getting-started.md) ·
[Examples](docs/examples.md) ·
[Ask a Question](https://github.com/mrcankleds/pw-booty-strap/discussions)

</div>

```sh
npx pw-booty-strap my-tests --install
```

## Starting Points

| I want to…                                | Start here                                                                | Then                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Try Playwright, offline after the install | `npx pw-booty-strap my-tests --install`                                   | `cd my-tests`, then `npm test`                                                             |
| Test my site with Playwright's locators   | `npx pw-booty-strap my-tests --url http://localhost:3000 --install`       | [Write a test](docs/getting-started.md#write-a-test-of-your-own-site) that opens a page    |
| Get page objects and tests from my site   | `npx pw-booty-strap my-tests --pom --url http://localhost:3000 --install` | [Draft a page](docs/getting-started.md#get-tests-written-for-you), then generate its tests |
| Add to the Playwright tests I have        | `npx pw-booty-strap add pom --dry-run`                                    | Read the plan, then [run it](docs/existing-projects.md) without `--dry-run`                |
| Try a typed API client                    | `npx pw-booty-strap my-tests --api --install`                             | [Call the example API](docs/api-testing.md#quick-start)                                    |

Put your site's address in place of `http://localhost:3000`, and start the site first if it runs on your
machine.

## Point It at a Page, Get Its Tests

`draft` opens a page of your site and writes a page object for it. `ui:generate` writes the tests.

<p align="center">
    <img src="https://mrcankleds.github.io/pw-booty-strap/img/demo-ui.svg" alt="A terminal. The command draft /login writes a page object, ui:generate writes its tests, and six tests pass: the page opens and shows its parts, has no accessibility problems, fits on a small screen, can be used with only a keyboard, and meets its minimum Lighthouse scores for performance, best practices and SEO on desktop and mobile." width="680" />
</p>

That is real output, only shortened. The page object is a few lines that you can read, edit and use
in [tests of your own](#page-objects):

```ts
import { button, definePage, textInput } from 'pw-booty-strap/pom';

export class LoginPage extends definePage({
    path: '/login',
    sections: {
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            submit: button('Sign in'),
        },
    },
}) {}
```

## Point It at an API, Get Its Tests

Name your OpenAPI document, or your [GraphQL schema](docs/graphql.md), in the config, and set `generateTests: true` under `apiOptions`.
`generate-api` then writes a typed client from it, and tests for every endpoint: what it does, what it
must refuse, and who it must keep out.

The tests are off until you ask, because they create, change and delete records. Point `baseUrl` at a
[test environment](docs/generated-tests.md#setup).

<p align="center">
    <img src="https://mrcankleds.github.io/pw-booty-strap/img/demo-api.svg" alt="A terminal. The command generate-api writes a client and tests from the OpenAPI document of a shop, and 54 tests pass. Among them: POST /products creates a product, PATCH /products/{id} with price as text is refused, and DELETE /products/{id} without a sign-in is refused." width="680" />
</p>

That is one resource of the [example shop](docs/examples-api.md). Add a line that says who may change
a product, and it [checks the permissions](docs/generated-tests.md) as well.

## Features

- **A working start.** Config, strict TypeScript and an example test that passes offline
- **Less repetitive code.** Say what is on a page, and use [ready-made components](docs/components.md)
  for dialogs, tables, date pickers and more
- **UI tests written for you.** They check your pages, their links, their
  [accessibility](docs/accessibility.md), and their [speed and SEO](docs/lighthouse.md)
- **API tests written for you.** Get them [for every endpoint](docs/generated-tests.md), with a typed
  client that validates each response
- **Tests that tidy up.** What a test creates through your API is
  [deleted afterwards](docs/cleaning-up.md), even when it fails
- **Sign-in handled for you.** Tokens are [fetched, cached, refreshed and shared](docs/authentication.md)
  between workers
- **Safe to try.** Existing files are never overwritten, and `--dry-run` shows the plan first
- **Still plain Playwright.** You keep the standard test runner (`@playwright/test`), and every file
  in the new project is yours to edit

## Quick Start

You need Node.js 22.18 or newer.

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

Give several addresses to draft several pages, or use `draft --links /` to pick from the pages that
your home page links to. The names in a new page object come from your page, so check that none is
private before you commit it. Then have the tests written, and run them:

```sh
npm run ui:generate
npm test
```

If one fails, it may have found something to improve on your page. Next,
[write a test yourself](docs/getting-started.md#write-a-test-of-your-own-site).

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

## Add What You Need

There are three layers. Use one, two or all of them:

| Layer        | Flag     | What you get                             | Guide                                    |
| ------------ | -------- | ---------------------------------------- | ---------------------------------------- |
| Page objects | `--pom`  | Typed pages, components and UI tests     | [Page Objects](docs/page-objects.md)     |
| API testing  | `--api`  | A typed client with responses validated  | [API Testing](docs/api-testing.md)       |
| Sign-in      | `--auth` | Tokens cached and shared between workers | [Authentication](docs/authentication.md) |

```sh
npx pw-booty-strap my-tests --pom --api --auth --install
```

Add `--lint` for ESLint, which finds mistakes such as a missing `await`: see [Linting](docs/linting.md).
Add `--ai` for a skill that tells your AI assistant how to use this package: see
[AI Assistants](docs/ai-assistants.md).
Then `npx pw-booty-strap add ci` writes a GitHub Actions workflow: see [CI](docs/ci-and-debugging.md).

Already have a project? [Add them to it](docs/existing-projects.md), in TypeScript or JavaScript:

```sh
npx pw-booty-strap add pom api auth
```

Tests in Python? [Write the first ones](docs/python.md) from the pages of your site.

### Page Objects

Use what is on a page by name:

```ts
test('sign in', async ({ page }) => {
    const login = await new LoginPage(page).goto();
    await login.form.email.fill('ada@example.com');
    await login.form.password.fill('correct horse');
    await login.form.submit.click();
});
```

### API Tests

List your APIs in `playwright.config.ts`, and run `npm run api:generate`. Your backend can be in
[any language](docs/backends.md):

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

Your editor then completes every endpoint, and a response that breaks the schema fails the test:

```ts
import { expect, test } from './api/index.js'; // generated from your OpenAPI documents

test('the shop is open', async ({ api }) => {
    const status = await api.shop.endpoint('/status').get();
    expect(status.ok).toBe(true);
});
```

### Sign-In

Say who calls the API and who is signed in to the browser. OAuth 2, JWT, basic auth, custom login
endpoints and login pages are covered:

```ts
test.use({ identity: { api: 'admin', ui: 'shopper' } });
```

## Comparison

`npm init playwright` is Playwright's own starter. If a config and example tests are all you need,
use it. This package starts in the same place and goes further:

|                                       | `npm init playwright`                                                      | `pw-booty-strap`                                                    |
| ------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Config and an example test            | Yes                                                                        | Yes                                                                 |
| Installs the browsers                 | Yes                                                                        | With `--install`                                                    |
| GitHub Actions workflow               | Optional                                                                   | [With `add ci`](docs/ci-and-debugging.md)                           |
| JavaScript                            | Yes                                                                        | [In your own project](docs/existing-projects.md)                    |
| Python                                | No, but Playwright has [its own](https://playwright.dev/python/docs/intro) | [Page objects and first tests](docs/python.md)                      |
| Page objects with components          | No                                                                         | With `--pom`                                                        |
| Typed API client from OpenAPI         | No                                                                         | With `--api`                                                        |
| Typed API client from GraphQL         | No                                                                         | [With `--api`](docs/graphql.md)                                     |
| Tests generated from pages and schema | No                                                                         | [UI](docs/generated-ui-tests.md) and [API](docs/generated-tests.md) |
| Token handling                        | No                                                                         | With `--auth`                                                       |
| Linter for common test mistakes       | No                                                                         | [With `--lint`](docs/linting.md)                                    |
| Skill for AI assistants               | [For Playwright](https://playwright.dev/docs/test-agents)                  | [With `--ai`](docs/ai-assistants.md)                                |

Choose something else if:
- You want the lower-level `playwright` library, or component testing
- You use Yarn Plug'n'Play, which is not supported
- Your project has to stay on Zod 3 and you want API testing, which needs Zod 4. Without API testing,
  see [Troubleshooting](docs/troubleshooting.md) for a setting that npm needs
- You need a stable 1.x API. This package is pre-1.0: see [Versions and Stability](docs/stability.md)

## Guides

The [documentation site](https://mrcankleds.github.io/pw-booty-strap/) has every guide, and the API
reference for every exported class, function and type.
- **Start:** [Get Started](docs/getting-started.md) · [Existing Projects](docs/existing-projects.md) ·
  [Python](docs/python.md) · [Examples](docs/examples.md) · [Identities and API Tests](docs/examples-api.md)
- **Page objects:** [Page Objects](docs/page-objects.md) · [Component Library](docs/components.md) ·
  [Accessibility](docs/accessibility.md) · [Lighthouse](docs/lighthouse.md) ·
  [Generated UI Tests](docs/generated-ui-tests.md)
- **API:** [API Testing](docs/api-testing.md) · [GraphQL](docs/graphql.md) ·
  [Backends](docs/backends.md) · [Generated API Tests](docs/generated-tests.md) ·
  [Cleaning Up](docs/cleaning-up.md)
- **Sign-in:** [Authentication](docs/authentication.md)
- **Running:** [Tags](docs/tags.md) · [Linting](docs/linting.md) ·
  [AI Assistants](docs/ai-assistants.md) · [CI and Debugging](docs/ci-and-debugging.md) ·
  [Troubleshooting](docs/troubleshooting.md)
- **Reference:** [Upgrading from 0.5](docs/upgrading-from-0.5.md) ·
  [Versions and Stability](docs/stability.md) ·
  [Changelog](https://github.com/mrcankleds/pw-booty-strap/blob/main/CHANGELOG.md)

Rather see a whole project? The [examples](docs/examples.md) test an online shop and the company that
delivers its parcels, with two sites and three APIs.

## Contributing

You do not have to write code to help:
- [Report a bug](https://github.com/mrcankleds/pw-booty-strap/issues/new?template=bug-report.yml), or
  a guide that left you stuck
- [Suggest a feature](https://github.com/mrcankleds/pw-booty-strap/issues/new?template=feature-request.yml)
- [Ask a question](https://github.com/mrcankleds/pw-booty-strap/discussions). If you wondered,
  somebody else did too
- Give the repository a star, so that others can find it

Want to write some? The [contributor guide](https://github.com/mrcankleds/pw-booty-strap/blob/main/CONTRIBUTING.md)
takes you from a clone to a pull request. Please report security problems privately, as the
[security policy](https://github.com/mrcankleds/pw-booty-strap/blob/main/SECURITY.md) explains.

## Licence

[MIT](LICENSE). This is an independent project, not affiliated with Microsoft or the Playwright team.
