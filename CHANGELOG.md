# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 0.10.0 - 2027-01-02

There is nothing to generate again after the update: your clients and tests stay the same, and so do the versions
of the `@hey-api` packages. If `generate-ui` now stops because two files export the same page object, rename one.

### Added

- A new project with `--api` has **a test that calls the example API**, `tests/example-api.spec.ts`. It passes
  offline, with nothing to paste. For a project that you have,
  [API Testing](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/api-testing.md#quick-start) shows the
  same file, and how to go on with your own API

### Changed

- A new project now says how to go on from the example to **a test of your own site**, with the commands for your
  package manager, and for an address with a path such as `https://example.com/shop/`. With `--api`, it says how to
  put your own API in place of the example
- `draft` now ends with the command that writes the tests of the new page. With `--identity`, it also says how to
  have those tests open the page as the same person
- `add` now prints **one numbered list** of what is left to do, in the order to do it: install, edit, then run.
  `--dry-run` prints the same list, and the last step runs the new specs
- [Existing Projects](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/existing-projects.md) starts with
  two ways to begin, and says which `test` to import in your specs. `add` links to that table
- [Page Objects](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/page-objects.md#your-first-page)
  starts with the shortest page object and its test, and says when to use `web.open`, `web.create` or
  `new LoginPage(page)`. Classes written by hand come later
- `--help` starts with examples, and groups the commands by what they are for. The README and
  [Get Started](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/getting-started.md#starting-points)
  begin with a table that says which command to start with
- The `ui` setting of a new project with `--pom` is 5 lines instead of 27, and `add pom` prints the same. One
  comment names every check that you can turn off, and `lighthouse: true` stands for the default scores. The checks
  are the same as before. The long form is in
  [Generated UI Tests](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/generated-ui-tests.md#every-check-in-one-config)
- `.env.example` says who each setting is for and how to install another browser, and
  [Get Started](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/getting-started.md#environment-and-browsers)
  has a table of where each setting belongs
- [Troubleshooting](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/troubleshooting.md) is now sorted by
  what you were doing when the error came, and
  [Authentication](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/authentication.md#several-apis-or-sites)
  says how to test with several APIs, sites or users

### Fixed

- `generate-ui` and `draft` now say when two files export the same page object as a constant, as in
  `export const LoginPage = definePage({ … })`. Before, they said so only for classes, and `generate-ui` could
  leave both pages out without a word
- `add` no longer says to run a `ui:generate` or `api:generate` script that belongs to another tool. It shows the
  command to run instead
- `npm install` in a new project with `--api` no longer reports moderate vulnerabilities. They came from
  `js-yaml`, a dependency of the client generator. For a project that you have, see
  [A Fixed js-yaml](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/troubleshooting.md#a-fixed-js-yaml)

## 0.9.0 - 2026-12-31

### Added

- **Shorter mocks.** `util.network.mock.operation` makes the fields that you leave out from the schema, so give
  only those that matter, such as `{ status: 'shipped' }`, or no body at all. It returns the whole body. See
  [Mocking in Page Tests](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/api-testing.md#mocking-in-page-tests)
- **A workflow for GitHub Actions.** `npx pw-booty-strap add ci` writes it for your package manager and the browsers
  in your Playwright config, also in a monorepo. The guide has examples for GitLab and Azure too. See
  [CI and Debugging](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/ci-and-debugging.md#github-actions)
- **Tests of empty forms, for the pages you choose.** Say in `page-data.ts` how to send the form and which fields
  are required, and `generate-ui` writes a test that sends it empty. Each field must say that it is missing, in a
  way that a screen reader finds too. See
  [Forms](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/generated-ui-tests.md#forms)

## 0.8.0 - 2026-12-31

### Added

- **Page objects in Python.** `npx pw-booty-strap draft /login --language python` writes a plain Playwright
  class. It works in a Python project without a Playwright config: say where your site is with `--base-url`.
  See [Python](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/python.md), a guide from an
  empty folder to tests behind a sign-in
- **Tests in Python.** Add `--tests` for first pytest tests: the page opens, shows its parts, and fits on a
  small screen

### Changed

- `draft --links` repeats your other flags, such as `--identity`, in the command that it prints

## 0.7.1 - 2026-12-31

### Fixed

- `npm run lint` no longer fails on the client of a GraphQL API without enums or input types. Run
  `npx pw-booty-strap generate-api` once to get this
- `totp` answers at once when it is given a very long secret that is not valid

## 0.7.0 - 2026-12-30

After the update, run `npx pw-booty-strap generate` once. It brings your generated clients and tests up to
date.

### Added

- **No list of page objects to keep.** `ui: { pages: 'tests/pages/*.page.ts' }` finds them, and
  `generate-ui` and `draft` write the `index.ts` beside them. New projects start with this. An
  `index.ts` of your own still works, and is never replaced
- **Several drafts at once**, as in `draft /login /basket /account`
- **`draft --links /`** lists the pages that a page links to, and drafts the ones you pick
- **ESLint, if you want it.** `--lint` for a new project, or `add lint` for one you have, finds mistakes
  such as a missing `await` or a forgotten `test.only`. You keep TypeScript 7. If you have a linter, it
  adds no other, and says how yours can check your tests
- **A skill for AI assistants, if you want it.** `--ai` for a new project, or `add ai` for one you have,
  tells Claude Code, Codex, GitHub Copilot, Cursor or Antigravity to use what is in this package before
  writing its own. With `--learning`, it explains its choices and leaves the assertions to you. See
  [AI Assistants](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/ai-assistants.md)
- **Sites with a second step.** `totp` makes the codes of an authenticator app, as an input of `uiLogin`
- **Logins in `sessionStorage`**, as with Microsoft's MSAL, are saved with `{ sessionStorage: true }`
- **Passkeys** are saved with `{ passkeys: true }`, with Playwright 1.65 or later
- **Sites that are not in English.** Say once what yours calls its buttons, as in
  `ui: { words: { next: 'Suivant' } }`, for `Stepper`, `Carousel`, `Pagination` and `DatePicker`
- **A generated keyboard test:** Tab reaches every part of a page that a visitor can use, and never gets
  stuck. **Run `npx pw-booty-strap generate-ui` to get it. It can find problems on your pages.** Turn it
  off with `ui: { keyboard: false }`. See
  [Keyboard](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/generated-ui-tests.md#keyboard)
- **Accessibility checks in dark mode and high contrast**, with
  `ui: { accessibility: { modes: ['dark', 'high-contrast'] } }`
- **Streams.** `stream` reads `text/event-stream` and JSON Lines one typed item at a time, as in
  `api.shop.endpoint('/stock/updates').get.stream().take(3)`. Generated tests open them too. See
  [Streams](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/api-testing.md#streams)
- **GraphQL.** Name the schema, as in `reviews: { schema: 'docs/api-schema/reviews.graphql' }`, and call
  `api.reviews.query.products({ id: true, name: true })`. The answer has just the fields that you asked
  for, also for TypeScript. `generate-api` writes tests as well. It needs the package `graphql`. See
  [GraphQL](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/graphql.md)
- **`sampleFile('image/png')`** makes a small, valid file to upload. Generated tests use it, so you
  supply none
- **Generated tests for the forms of Swagger 2.0**, which were skipped before
- What to use and what to set up for Entra ID, Okta, Auth0, Google, Keycloak and Cognito

### Changed

- `generate-api` says that it wrote no tests when `generateTests` is not set, and how to get them
- The message about a part that is not visible says that it may have lost its label. The generated
  accessibility test then still makes its own check, so it can name the cause. Run
  `npx pw-booty-strap generate-ui` once to get this
- An operation that only answers with a stream has no plain call any more, because that waited for an end
  that may never come. Use its `stream`. Run `npx pw-booty-strap generate-api` once to get this
- `DatePicker` reads months in the language that the page declares, such as `<html lang="fr">`. English
  still works everywhere, and so does your own `monthLabel`

### Fixed

- `draft` leaves out greetings with a name in more languages, and numbers written in other digits
- **Files can be sent and received with the typed client.** The check before sending refused every
  `File` and `Blob`. Run `npx pw-booty-strap generate-api` once to get this
- A form of Swagger 2.0 is sent with its fields when the document does not say how, and as
  `multipart/form-data` whenever it has a file
- A mistyped short option, such as `--pmo`, gets a suggestion

## 0.6.0 - 2026-12-29

See [Upgrading from 0.5](https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/upgrading-from-0.5.md) for the config edits and how to regenerate UI tests.

### Added

- `defineEnv` loads an optional environment file and resolves typed defaults. New starters include
  `env.ts` and a secret-free `.env.example`. `add` keeps existing environment files and shows the
  entries to add
- `browsers` adds Playwright projects from engines, installed Chrome and Edge channels, and devices.
  Pick a named list in `.env` or CI with `BROWSERS`
- `within` scopes a section's typed page-object parts to a container. Drafted page objects can also
  group repeated names under distinct landmarks when each part is unambiguous in its own landmark

### Changed

- Set accessibility and Lighthouse options in `ui`. Lighthouse scores now belong to each device.
  Use `'report'` instead of `0` and omit scores previously set to `true`
- Settings such as the small-screen width and ignored links apply on the next run.
  Regenerate UI tests after adding or removing a test kind
- `@playwright/test` is now a required peer dependency, because every new project uses it
- Biome formats the repository and documentation samples. ESLint continues to run the existing
  Playwright, TypeScript and TSDoc rules
- The Release workflow relies on checks from the matching CI run, tests the packed package, and
  drafts release notes from this changelog after staging on npm

## 0.5.2 - 2026-12-29

A new look, and test titles that say what a page is held to. After you upgrade, run
`npx pw-booty-strap generate-ui` once to get the new titles.

### Added

- **Your own width for the test of small screens**, as in `ui: { smallScreens: { width: 375 } }`. It is 320 pixels
  unless you change it. See [Small Screens](docs/generated-ui-tests.md#small-screens)

### Changed

- **The titles of generated UI tests name their limits**, such as `fits on a small screen (320 pixels wide)` and
  `meets its minimum Lighthouse scores on desktop (performance 50, best practices 80, SEO 80)`. They follow your
  settings. In `page-data.ts`, `skip` takes the title without the brackets
- `fits on a screen 320 pixels wide` is now called `fits on a small screen`. **If you skip that test in
  `page-data.ts`, change its title there.** Your editor marks the old one
- **The first line of every generated file is now** ``// Generated by `pw-booty-strap`. DO NOT EDIT.`` Files with the
  old line are still recognised, so the next run replaces them as usual
- **A logo**: meet Maskman, a winking theatre mask who tips his cowboy boot like a top hat
- **A new README**, which shows the commands and the tests that you get from them
- **The documentation site has a new, dark look and a search.** Press `Ctrl+K`, or `⌘K` on a Mac. The search runs in your
  browser and sends nothing to anybody
- **The documentation shows its samples in TypeScript or JavaScript.** A sample whose code differs
  between the two has a switch above it. One choice changes them all and is remembered
- **The API reference is shorter to read.** What a method takes, returns and throws is one small list
- **Tables in the documentation are easier to read.** Each one is a panel as wide as the text. Long error messages
  wrap, and rows stack where there is little room. In the API reference, everything about a method or an option is in one such panel, and inherited methods
  link to their one description
- Search engines and shared links show a clearer title and description for every page of the documentation

## 0.5.1 - 2026-12-28

Shorter generated tests with clearer names. **After you upgrade, run `npx pw-booty-strap generate` once.** The
page tests that 0.5.0 wrote do not work with this version.

### Added

- **Lighthouse scores for each device.** `desktop` and `mobile` in `lighthouseOptions` also take scores of their
  own, such as `mobile: { performance: 40 }`. The report shows each score beside the lowest that passes, also
  when the test passes. New projects have every limit as a number in their config. See
  [Choose Your Checks](docs/lighthouse.md#choose-your-checks).
- **New projects list every kind of page test in their config**, each with what it checks, so you can see what
  there is to turn off. `apiData` was missing.
- **`Selectable`**, the shared base of `Option`, `Row`, `Tab` and `TreeItem`. Extend it for an element of your own
  that uses `aria-selected`.

### Changed

- **Generated page tests are shorter, and their names say what is checked.** Both Lighthouse tests come from one
  loop, the tests of a page are grouped under its name, and `has good Lighthouse scores` is now
  `meets its minimum Lighthouse scores`. The files no longer list the parts of a page: they are read from your
  page object, so a new part is checked without generating again.
- **Generated API tests are shorter.** Tests that are the same for `PUT` and `PATCH` come from one loop, values
  that several methods accept or refuse are listed once, and tags that all tests of a file share are on the
  group. Every test keeps its title and tags. The API tests that 0.5.0 wrote still work.
- **`skip` in `page-data.ts` takes the title without the page's name**, such as
  `{ 'has no accessibility problems': 'Known bug 123' }`. Your editor completes the titles, and a wrong one is
  a type error.
- **Changed methods of `PageTests`**, which only generated tests call. `open` also checks that the page shows its
  parts, in place of `expectShown`. `expectFitsSmallScreen` opens the page itself, in place of
  `skipWithoutSmallScreens`. `tags` takes no arguments.

## 0.5.0 - 2026-12-28

More tests written for you. The new kinds are on when you generate again, and each has a switch to turn it
off. Until then, nothing changes.

### Added

- **Tests of API filters.** A list with a query parameter that has the name of a field, such as
  `?name=`, gets a test that only matching records come back. Run `generate-api` to get them, or turn them
  off with `generateTests: { filters: false }`. See [Filters](docs/generated-tests.md#filters).
- **A switch for each kind of generated API test.** `generateTests: { brokenValues: false }` leaves one
  out, for every API or for one. `true` still writes them all. See
  [Excluding Tests](docs/generated-tests.md#excluding-tests).
- **Tests of small screens.** `generate-ui` writes a test for each page that it does not scroll sideways
  when it is 320 pixels wide, as WCAG 1.4.10 asks. **After you generate again, it may find a real problem
  on your pages.** Turn it off for one page with `smallScreens: false` in `page-data.ts`, or for all with
  `ui: { smallScreens: false }`. See [Small Screens](docs/generated-ui-tests.md#small-screens).
- **A test of links and images.** `generate-ui` writes one test for all your pages. It asks your site for
  each address that they link to or show, without a sign-in, and names those that answer `404`, `410`, or
  `500` and above. **After you generate again, it may find a real problem on your pages.** Leave paths
  alone with `ui: { links: { ignore: ['/admin/*'] } }`, or turn it off with `ui: { links: false }`. See
  [Links and Images](docs/generated-ui-tests.md#links-and-images).
- **Tests of pages that need a sign-in.** In a project with a saved login, `generate-ui` also opens each
  page without it. A page that is closed, or that hides some parts, gets one test that it stays so. The
  command names the pages that are the same for everybody. It never looks for a login form, so any kind of
  sign-in works. Change what it found with `needsSignIn` in `page-data.ts`, or turn it off with
  `ui: { signIn: false }`. See
  [Pages That Need a Sign-In](docs/generated-ui-tests.md#pages-that-need-a-sign-in).
- **Data tests for pages without a typed API.** Give a page `dataFrom: '/api/products'` in `page-data.ts`,
  and `generate-ui` writes tests of what it shows when there is nothing to show and when its API fails.
  It works with your own classes too. See
  [Pages Without a Typed API](docs/generated-ui-tests.md#pages-without-a-typed-api).
- **A warning about YAML merge keys.** `generate-api` does not support `<<: *name` in a schema, and used to
  leave out what it stands for without a word. Now it names the places. See
  [YAML Merge Keys](docs/backends.md#yaml-merge-keys).

### Fixed

- `page-data.ts` accepts `whenApiFails` for a page whose `endpoint` answers one record. Before, the types
  refused it, although `generate-ui` could suggest it.

## 0.4.0 - 2026-12-27

Less to set up: from nothing to tests of your own page in a few commands.

### Added

- **OpenAPI 3.2.** `generate-api` reads it. What the client cannot send, such as the `QUERY` method, is
  left out with a warning. See [OpenAPI 3.2](docs/backends.md#openapi-32).
- **YAML from a URL.** `schema` can be the address of a YAML document, whatever the address ends in.
- **Several layers at once.** `add pom api auth` writes them together, with one list of changes and one
  install command. See [Add Layers](docs/existing-projects.md#add-layers).
- **`generate`** writes the API client and then the UI tests, for what your config lists. New projects
  with `--api` and `--pom` have it as a script. See
  [Generate Everything](docs/getting-started.md#generate-everything).
- **`--url`** sets the address of the site you test, for a new project and with `add`. See
  [The Address of Your Site](docs/getting-started.md#the-address-of-your-site).
- **`--install`** runs the printed steps for you: it installs the packages and browsers, then generates.
  With `add` it installs the packages only. Without the flag nothing is installed, as before. See
  [Install Everything at Once](docs/getting-started.md#install-everything-at-once).
- **`draft`** writes a first page object from a page of your running site, for you to edit. It only looks,
  leaves out what looks private, and never replaces a file. See
  [Draft a Page](docs/page-objects.md#draft-a-page-from-your-site).

### Changed

- `draft` is now a command, and `install` is taken for a mistyped `--install`. To create a project in a
  folder with one of these names, write `./draft` or `./install`.
- After `add`, the words `pom`, `api` and `auth` are always layers. For a folder with such a name, write a
  path: `add pom ./api`.
- Generated tests skip operations that answer with JSON Lines, such as `application/jsonl`, as they do
  for other streams. The client would read the lines as one JSON value and fail.
- `generate-api` refuses YAML that is small but becomes huge when its aliases are written out, or that
  has an alias inside itself. Before, such a file ended in a crash.

### Fixed

- Generated UI tests no longer report a redirect for a page two or more folders below a `baseURL` that
  has a path, such as `./admin/users`.

## 0.3.0 - 2026-12-27

Works with more of what you already have: your page classes, your folders, your language and your
backend.

### Added

- **Your own page classes.** `generate-ui` also writes tests for classes that extend `BasePage`, and
  for plain classes that take a `page`. See
  [Supported Classes](docs/generated-ui-tests.md#supported-classes).
- **JavaScript projects.** Your config, page objects and specs can be JavaScript, with `import` or
  `require`. This is now tested on Linux and Windows. See
  [JavaScript Projects](docs/existing-projects.md#javascript-projects).
- **Monorepos with one `package.json`,** such as many Nx workspaces. `add` uses the nearest one above
  the project and says which file to change. See
  [Projects Without a package.json](docs/existing-projects.md#projects-without-a-packagejson).
- **Lighthouse on desktop and mobile.** Turn either off with `desktop` or `mobile` in
  `lighthouseOptions`, or choose one with `lighthouse.check({}, 'mobile')`. See
  [Lighthouse](docs/lighthouse.md).
- **`refusals`** in `playwright.config.ts` lists the statuses that count as a refusal in generated API
  tests, for all APIs or for one. See
  [Refusal Statuses](docs/generated-tests.md#refusal-statuses).
- **A guide for any backend.** [Backends](docs/backends.md) says where Java, .NET, Python, PHP, Ruby,
  Node.js and Go frameworks keep their OpenAPI document.

### Changed

- `add` puts new files in the `testDir` of your Playwright config, no longer always in `tests/`. See
  [Test Folder](docs/existing-projects.md#test-folder).
- The next `generate-ui` changes these generated tests:
  - The Lighthouse test of each page becomes two, whose titles end in `on desktop` and `on mobile`. If
    `skip` in `page-data.ts` has the old title, change it.
  - Page classes that were left out before get tests. To leave one out, do not export it from the file
    that `ui.pages` names.
- Generated API tests compare the fields inside a request body such as `{ "data": { … } }`. Before,
  they checked only the status.

### Fixed

- Generated API tests convert an identifier that is text in a body and a number in the path, as in
  JSON:API, or the other way round. Before, they failed.
- Operations that only take or answer with XML, or that answer with a stream of events, get skipped
  tests that say why. Before, those tests failed.
- `add` prints an install command that pnpm and Yarn 1 accept at the root of a workspace.
- `generate-api` says why a schema could not be downloaded, such as a server that is not running or a
  certificate that Node does not trust. For OpenAPI 3.2, which it cannot read yet, it says what to set.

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
