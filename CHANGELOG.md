# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 0.2.0 - 2026-12-27

### Added

- **Lighthouse checks.** The `lighthouse` fixture of `pw-booty-strap/pom` checks a page's speed,
  accessibility, good practice, SEO and use by AI agents. Turn each check on or off, or set its
  lowest score, with `lighthouseOptions` in `playwright.config.ts`. It needs the optional package
  `lighthouse` and Chromium. If your project already has a `lighthouse` older than 13.9.1, upgrade it
  first. See [Lighthouse](docs/lighthouse.md).
- `generate-ui` writes a Lighthouse test for each page object when `lighthouse` is installed. New
  projects with `--pom` have it. Turn it off with `ui: { lighthouse: false }`.
- `allowPermanent` in `playwright.config.ts` lets generated API tests make changes that cannot be
  undone, such as a `POST` to an endpoint without a `DELETE`. Set it for every API in `apiOptions`, or
  for one under `api`. Before, each endpoint needed it in `test-data.ts`. See
  [Throwaway Environments](docs/generated-tests.md#throwaway-environments).

## 0.1.1 - 2026-12-25

### Fixed

- With `cleanUp`, each `beforeAll` hook that created something slowed down every later test in its
  worker. Hooks now share their connections.
- A `beforeAll` hook that calls the API as a user with a browser login, such as `apiAs('admin')`,
  no longer fails with a timeout of about 100 ms once the login is done.
- `Slider` accepts a script's rounding errors: `0.30000000000000004` is `0.3`.
- `AlertDialog.expectMessage` and `expectExactMessage` wait for an `aria-describedby` that is added
  after the dialog opens.
- `Stepper.next` and `previous` no longer end early when the page takes the current mark away for a
  moment and puts it back on the same step.
- `withTag` no longer finds every test in a folder that is named like the tag, such as `@api/`.
- `generate-api` types a path parameter that the schema does not describe as text, with a warning.
  Before, the generated code did not compile.
- `generate-api`, `generate-ui` and `clean-up` load a Playwright config that imports a `__dirname`,
  `__filename` or `require` from another file.
- Creating a project in a folder that is a broken symbolic link says so, without a stack trace.

## 0.1.0 - 2026-12-25

The first release. It is an early version, so the API can still change: see
[Versions and Stability](docs/stability.md).

### Added

- **Project starter.** `npx pw-booty-strap my-tests` creates a Playwright Test project with
  strict TypeScript and an example test that passes offline. Existing files are never overwritten,
  and `--dry-run` shows the plan first.
- **Existing projects.** `pw-booty-strap add pom`, `add api` and `add auth` add one layer to a
  project you already have, then list what to install and change. A project without a Playwright
  config gets one. See
  [Existing Projects](docs/existing-projects.md).
- **Page objects** (`pw-booty-strap/pom`). Describe what is on a page, area by area, and use
  it by name (`login.form.email`), with ready-made components for dialogs, tables, menus, date
  pickers and more. Types are inferred, so there is rarely one to import. See [Page Objects](docs/page-objects.md) and the [Component Library](docs/components.md).
- **API testing** (`pw-booty-strap/api`). `generate-api` turns an OpenAPI document into a typed
  client that validates every response, with typed mocks for page tests. List one API or several in
  `playwright.config.ts`, using this package's `defineConfig`. A schema that needs a sign-in is
  downloaded as one of your identities. See [API Testing](docs/api-testing.md).
- **Generated tests.** With `generateTests`, `generate-api` also writes API tests for what each
  endpoint does, what it refuses, values at its schema's limits and who may do what (`permissions`),
  using your own values where you give them. See [Generated Tests](docs/generated-tests.md).
- **Generated UI tests.** `pw-booty-strap generate-ui` writes tests for your page objects to
  `tests/generated/ui/`: that each opens, is accessible, shows its data, and says when there is none or
  when the API fails. `tests/pages/page-data.ts` holds what only you know. See
  [Generated UI Tests](docs/generated-ui-tests.md).
- **Tags.** `TAGS`, `defineTags` and `withTag` group tests, with related tags together
  and narrower tags below wider ones, such as `@crud/create`. Every generated test has tags, and new
  projects use them to run API and accessibility tests once. See [Tags](docs/tags.md).
- **Accessibility checks.** The `accessibility` fixture of `pw-booty-strap/pom` checks a page
  or a part of it with axe. It needs the optional package `@axe-core/playwright`. See
  [Accessibility](docs/accessibility.md).
- **Clean-up.** With `cleanUp`, what tests create through your APIs is deleted after each test, and
  `pw-booty-strap clean-up` deletes what a stopped run left. See
  [Cleaning Up](docs/cleaning-up.md).
- **Authentication** (`pw-booty-strap/auth`). Named identities with OAuth 2, JWT, login request,
  basic, static and custom credentials, plus browser logins that are saved and reused. A test can
  call the API as one user and be signed in to the browser as another, each with its own default. A
  user can have a separate token for each API. Tokens are cached, refreshed and shared between workers.
  `uiLogin` takes the user's details as inputs, and what a login types is kept out of reports and
  traces.
  See [Authentication](docs/authentication.md).

### Requirements

- Node.js 22.18 or newer, TypeScript 6.0 or newer, and `@playwright/test` 1.57 or newer (below 2).
- Yarn Plug'n'Play is not supported. See [Limits](docs/stability.md#limits).
