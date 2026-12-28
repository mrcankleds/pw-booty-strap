# Contributing

## Contributors

- mrcankleds: creator and maintainer.

## Contributor Guide

### Prerequisites

- [Bun](https://bun.sh) 1.5.0 or newer, the development package manager and test runner. CI uses
  1.5.0, set in [`.github/actions/setup/action.yml`](.github/actions/setup/action.yml).
- Node.js 22.18 or newer, as specified by `engines.node` in `package.json`. The CLI and
  `generate-api` run on Node.

### Setup

From a clean clone, these four commands install the dependencies and the browser, then run the unit
tests and the page-object specs:

```sh
bun install
bunx playwright install chromium firefox webkit
bun run test
bun run test:pom
```

The page-object and sign-in suites run in all three browsers; the other suites need only Chromium. To
use one browser, add its name, as in `bun run test:pom --project=chromium`. On Linux, add `--with-deps` to the install
command for the system libraries. You install browsers yourself, following
[Playwright's own documentation](https://playwright.dev/docs/browsers); local scripts report a
missing browser and do not download it. `bun run e2e` is the exception: it downloads Chromium.

To report a security problem, do not open a public issue: follow the
[security policy](SECURITY.md).

### Install from a Checkout

The CLI treats itself as a checkout when a `src/` folder is beside it. A project made from a
checkout with `--pom`, `--api` or `--auth` should use your copy of `pw-booty-strap`, not the
one on npm, so the CLI prints steps that pack and install it, with your paths filled in. By hand,
with the checkout and the project side by side:

```sh
# in the checkout
bun run build
node dist/cli.js ../my-tests --pom --api --auth --package-manager npm

cd ../my-tests
npm pack ../pw-booty-strap --pack-destination .
node -e "require('fs').renameSync('pw-booty-strap-<version>.tgz', 'pw-booty-strap-local-1.tgz')"
npm pkg set devDependencies.pw-booty-strap=file:./pw-booty-strap-local-1.tgz
npm install
```

- Replace `<version>` with the version in `package.json`: `npm pack` names the file after it.
- For pnpm, yarn or bun, change only the two `npm` words in `--package-manager npm` and the last
  line. `npm pack` and `npm pkg set` work for all four, as npm comes with Node.
- Change the manifest before installing. `pnpm add` and `bun add` of the tarball fail, because they
  look the existing dependency up in the registry first.
- To pick up changes to the checkout, build it, then repeat the steps from `npm pack` with a new
  number in the file name, such as `local-2`. If a change has no effect, check this: with the same
  name, npm, Yarn 1 and Bun keep the copy they installed before.
- Keep the tarball with the project, or installing on another machine or in CI will fail.

### Where Do I Change …?

Start at the file that makes the decision, follow it through, then run the first check. These are
focused checks; still run the [quality gates](#quality-gates) before you finish.

| I want to change                       | Start here                                                                             | Follow through to                                                                                                                                   | First check                                          |
| -------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| A flag or default                      | [`src/cli.ts`](src/cli.ts)                                                             | `src/scaffold/options.ts`, `src/scaffold/templates.ts`, then `templates/<layer>/` (see [Adding a flag and its layer](#adding-a-flag-and-its-layer)) | `bun test src/cli.test.ts src/scaffold`              |
| Conflict detection or rollback         | [`src/scaffold/scaffold.ts`](src/scaffold/scaffold.ts)                                 | `planProject` and `scaffoldProject` in that file                                                                                                    | `bun test src/scaffold/scaffold.test.ts`             |
| A template, atom, molecule or organism | [Page-object contributor rules](src/pom/README.md#rules-for-contributors)              | `src/pom/templates/`, `src/pom/atoms/`, `src/pom/molecules/<widget>/` or `src/pom/organisms/<widget>/`, then the `index.ts` of its level            | `bun run test:pom` and `bun run dts:check`           |
| Generated UI tests                     | [`src/ui/generate-ui.ts`](src/ui/generate-ui.ts)                                       | `src/pom/page-tests/`, which the generated tests run                                                                                                | `bun test src/ui` and `bun run test:pom`             |
| A setting for page tests               | [`src/define-config.ts`](src/define-config.ts)                                         | `src/ui/settings.ts` lists it, `src/ui/emit-page-tests.ts` writes the test, then the table in `docs/generated-ui-tests.md`                          | `bun test src/ui src/scaffold`                       |
| A setting in `page-data.ts`            | [`src/pom/page-tests/types.ts`](src/pom/page-tests/types.ts)                           | `IPageOptions` there, `PageTests.ts` beside it, then the table in `docs/generated-ui-tests.md`                                                      | `bun test src/editor-completions.test.ts`            |
| A setting for APIs                     | [`src/define-config.ts`](src/define-config.ts)                                         | `src/api/config.ts` validates it, `src/generate/config-file.ts` loads it, then the tables in `docs/api-testing.md`                                  | `bun test src/define-config.test.ts src/api`         |
| Generated API files                    | [`src/api/generate/generate.ts`](src/api/generate/generate.ts)                         | In `src/api/generate/`: `spec/` loads, `analyse/` interprets, `hey-api/` produces the SDK, `output/` renders and writes                             | `bun test src/api/generate`                          |
| Generated API tests                    | [`src/api/generate/crud-tests/emit-data.ts`](src/api/generate/crud-tests/emit-data.ts) | `endpoint-models.ts` and `specs/` beside it, then `docs/generated-tests.md`; generate the examples again                                            | `bun test src/api/generate` and `bun run test:api`   |
| Clean-up of test data                  | [`src/api/playwright/clean-up/`](src/api/playwright/clean-up)                          | `src/api/clean-up-command.ts`, then `docs/cleaning-up.md`                                                                                           | `bun test src/api/playwright` and `bun run test:api` |
| A live request or redirect             | [`src/api/client/client.ts`](src/api/client/client.ts)                                 | `src/api/client/fetch/playwright/fetch.ts`, then `src/api/client/fetch/transport/fetch-redirect.ts`                                                 | `bun test src/api/client` and `bun run test:api`     |
| Identity selection on a page           | [`src/api/playwright/test.ts`](src/api/playwright/test.ts)                             | `src/auth/runtime/identity-sides.ts`, `src/auth/runtime/fixtures.ts`, `src/api/playwright/page-registry.ts`, then `src/pom/utilities/index.ts`      | `bun run test:auth`                                  |
| Token acquisition, caching or refresh  | [`src/auth/runtime/IdentityManager.ts`](src/auth/runtime/IdentityManager.ts)           | `src/auth/runtime/token-store/TokenStore.ts` and the chosen module in `src/auth/providers/`; for a token per API, `src/api/client/token-for.ts`     | `bun test src/auth`                                  |

For something new, follow [Adding a Component](#adding-a-component),
[Adding an Auth Provider](#adding-an-auth-provider) or
[Adding a Flag and Its Layer](#adding-a-flag-and-its-layer).

### Rules That Must Hold

People trust the package with their files, secrets and test data. A change must not break these rules.
These tests guard them, so run them first.

| Rule                                                                    | Guarded by                                                                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Never overwrite or delete a file that a user wrote                      | `src/scaffold/scaffold.test.ts`, `src/generate/FileWriter.test.ts`                                            |
| Read and check every schema before writing anything                     | `src/api/generate/generate.test.ts`                                                                           |
| Never put a secret, a header or a full URL in an error or a log         | `src/api/client/fetch/playwright/fetch.credentials.test.ts`, `src/auth/providers/oauth2/token-errors.test.ts` |
| Send a credential only to its own origin                                | The first of those two, and `src/api/generate/spec/load.test.ts`                                              |
| Delete only what a test created or tracked, at an address in the config | `tests/api/clean-up.spec.ts`                                                                                  |
| An assertion fails on a wrong page, and when its component is missing   | `tests/pom/failing-assertions.spec.ts`, `tests/pom/molecules/text-field.spec.ts`                              |
| Load an optional package only when it is needed                         | `src/optional-peers.test.ts`                                                                                  |

### Adding a Component

Use [`Card`](src/pom/molecules/card/Card.ts) and [its spec](tests/pom/molecules/card.spec.ts) as the
model, and read the [page-object contributor rules](src/pom/README.md#rules-for-contributors). A
molecule does one small job; an organism holds or controls other content.

1. Create `src/pom/molecules/<name>/` or `src/pom/organisms/<name>/` with the folder in
   `kebab-case` and the class named after it: `alert-dialog/AlertDialog.ts`. Add `types.ts` and an
   `index.ts` that re-exports the class and its public types.
2. Choose the base class from `src/pom/base/`:

    | Base class                 | Use it for                                                                |
    | -------------------------- | ------------------------------------------------------------------------- |
    | `BaseComponent`            | Anything without the behaviour below                                      |
    | `OpenableComponent`        | Open while its root is visible; you write `close()`                       |
    | `ExpandableComponent`      | A `control` that expands a `popup`                                        |
    | `ExpandableItemsComponent` | Named items that expand and collapse; you supply `names` and `item(name)` |

3. In `types.ts`, follow [`card/types.ts`](src/pom/molecules/card/types.ts): `I<Name>Config`
   (extending `IElementsConfig`, which adds `elements`) and `T<Name>Locators`.
4. In the class, type the `config` parameter with `TInferableConfig`, so that names are inferred and
   unknown options fail to compile. If every option is optional, add the `root`-only overload with
   `TRootOnly` and give `TConfig` the default `TUnnamedConfig<I<Name>Config>`. Build `elements` with `createExtraElements`, check the names
   with `assertUniqueLocatorNames`, then pass the locators to `super`.
5. Use the shared method names (`select`, `expectSelected`, `next`, `previous`, `goTo`) and option
   types (`TActionOptions`, `TAssertionOptions`). Text assertions are partial (`expectTitle`, using
   `expectPartialText`) and have an exact twin (`expectExactTitle`, using `expectExactText`).
6. Apply the missing-widget rule: an assertion that could pass when the widget is not on the page,
   such as "nothing is selected" or a count of zero, must first require the root to exist. See
   `expectOnPage` in [`Breadcrumb`](src/pom/molecules/breadcrumb/Breadcrumb.ts). Assertions never
   change the page. A `close()` on a component with no trigger of its own starts with
   `requireOpen('<Name>')`; one that can reopen itself does nothing when already closed.
7. Write `tests/pom/<level>/<name>.spec.ts` with `page.setContent` markup, importing from the
   component's `index.ts`. Cover each method, a missing widget (with a short `timeout`), duplicate
   names, and compile-time mistakes with `@ts-expect-error` and a reason.
8. Add the folder to `molecules/index.ts` or `organisms/index.ts`, which makes all its names public. Run
   `bun test src/public-names.test.ts -u` and check that the snapshot has your names and no others. Add
   a sample to `COMPONENT_SAMPLES` in `tests/page-object-library.ts`, which checks that the component
   can be used in a published library.
9. The [API Reference page](tools/docs/README.md#how-the-api-reference-is-generated) is made from
   the folder automatically. A second class in the same folder also needs an entry in `COMPANIONS`
   in `tools/docs/typedoc/pages/page-objects.ts`. Add the component to
   [`docs/components.md`](docs/components.md).

To add an option to a component that exists, add it to `I<Name>Config` in its `types.ts` with a
comment, use it in the class, test it in the component's spec and mention it in
[`docs/components.md`](docs/components.md).

Check it with `bun run test:pom <name>`, `bun run docs:check`, `bun run dts:check`,
`bun run knip` and `bun test src/pom`. A component and its spec can pass the
[size limit](#pull-requests) of a pull request, so open an issue first to agree how to split it.

### Adding an Auth Provider

A provider is a function that returns an `ITokenProvider` (see `src/auth/types.ts`). Use
[`loginRequest`](src/auth/providers/login-request.ts) as the model for one that calls a server, and
[`staticToken`](src/auth/providers/simple/static-token.ts) for one that does not.

1. Add `src/auth/providers/<name>.ts`. A provider that needs several files gets a folder with an
   `index.ts`, like `providers/oauth2/`.
2. Return `kind`, `fingerprint`, `persist` and `acquire`, plus `refresh` if a token can be renewed.
    - `fingerprint` lists every option that changes which token you get. Pass secrets and getters
      as they are: the token store resolves the getters and hashes the result.
    - `persist: true` shares the token between workers and runs through the file cache.
3. Make the options extend `ITokenLifetimeOptions` (`tokenType` and `maxAge`). Durations are in
   milliseconds. Type secrets and per-environment settings as `TSecret`, and read them inside
   `acquire` with `resolveSecret(secret, label)`, so that nothing is read until it is needed.
4. The helpers in this recipe are in
   [`src/auth/internal/shared.ts`](src/auth/internal/shared.ts). For requests, use `context.fetch` through `fetchWithoutRedirects`, pass on `context.signal` and
   call `warnIfInsecure(url, context.log)`. An error gives the status and what to do, never the
   body, the full URL or a secret.
5. Build the result with `issueToken` from `providers/token.ts`, which applies the default type and
   the expiry rules.
6. Export the function and its types from `src/auth/index.ts`, with full TSDoc and an `@example`.
7. Test it next to the source, against `FakeOAuthServer` from `src/auth/testing/` when it needs a
   server. Cover the token, its expiry, a missing secret and a refused request, and check that the
   errors do not contain the secret.
8. Add an entry to `PROVIDERS` in `tools/docs/typedoc/pages/authentication.ts`, with the file in
   `sources` so that its types share the page; `bun run docs:check` fails on an export with no page.
   Describe it in [`docs/authentication.md`](docs/authentication.md#providers).

Check it with `bun test src/auth`, `bun run test:auth`, `bun run docs:check` and `bun run knip`.

### When a Test Fails

- Run one Playwright spec: `bun run test:pom card --project=chromium`. Add `--headed` to watch
  it, `--debug` to step through it, or `--trace on` to record a trace.
- Run one unit test by its name: `bun run test <path> -t "<part of the name>"`.
- The `pom`, `api` and `auth` suites write their results to `pw-booty-strap-<suite>-results` in
  the system's temporary folder. Open a trace with `bunx playwright show-trace <trace.zip>`.
- Set `PW_BOOTY_STRAP_LOG=debug` to see what the package does.

### Scripts

| Script                      | What it does                                                                   |
| --------------------------- | ------------------------------------------------------------------------------ |
| `bun run typecheck`         | Type-checks the package, examples and docs generator (TypeScript 7, strict)    |
| `bun run lint`              | ESLint, type-aware, zero warnings allowed; complexity at most 10 per function  |
| `bun run lint:size`         | Advisory: lists files over 600 lines (shown as warnings in the editor)         |
| `bun run knip`              | Finds unused files, exports and dependencies                                   |
| `bun run docs`              | Generates the API reference with TypeDoc into `tools/docs/docs/api` (ignored)  |
| `bun run docs:build`        | Builds the documentation site; broken links and anchors fail                   |
| `bun run docs:dev`          | Serves the documentation site locally while you edit                           |
| `bun run docs:check`        | TypeDoc validation only: any undocumented public symbol or bad link fails      |
| `bun run format`            | Prettier, writing changes                                                      |
| `bun run format:check`      | Prettier, checking only                                                        |
| `bun run fix`               | `eslint --fix`, then Prettier                                                  |
| `bun run test`              | Unit tests (`bun test`), no coverage                                           |
| `bun run test:coverage`     | Unit tests with coverage and thresholds, last 10 kept in `coverage/`           |
| `bun run test:pom`          | Page-object Playwright specs in Chromium, Firefox and WebKit                   |
| `bun run test:api`          | Typed API Playwright specs against a local server                              |
| `bun run test:auth`         | Auth specs against local servers, in Chromium, Firefox and WebKit              |
| `bun run test:examples`     | Runs the example suites in `examples/`                                         |
| `bun run test:drafts`       | Drafts page objects from the example sites, then tests the drafts              |
| `bun run test:targets`      | Specs against pinned sites and component libraries; downloads once, then local |
| `bun run build`             | Emit ESM and `.d.ts` to `dist/`                                                |
| `bun run dts:check`         | Build, then type-check the `pom`, `api` and `auth` type tests against `dist/`  |
| `bun run e2e`               | Generate, install, type-check and run starter projects; import as a consumer   |
| `bun run compat`            | Compatibility matrix (network, several minutes); pass case names to narrow it  |
| `bun run check:static`      | The checks that need no tests: types, lint, unused code, API docs, formatting  |
| `bun run check`             | Every static and test gate except `build`, `dts:check` and `e2e`               |
| `bun run verify`            | The full gate: `check`, then `dts:check` (which builds), then `e2e`            |
| `bun run examples:generate` | Generates the examples' API clients (runs before other scripts)                |
| `bun run targets:fetch`     | Downloads the pinned files for `test:targets`, once                            |
| `bun run api:fixture`       | Regenerates the API fixture if anything changed (runs before other scripts)    |

The generated tests in `examples/tests/generated/` are committed. After a change to a generator, run
`bun run pretest:examples` and commit the result; CI fails when they are out of date.

### Quality Gates

While you work, run the narrowest checks that cover your change:

| You changed                   | Run                                                              |
| ----------------------------- | ---------------------------------------------------------------- |
| Any TypeScript                | `bun run typecheck`                                              |
| A module with unit tests      | `bun test <file or folder>`                                      |
| A page-object class           | `bun run test:pom <spec name>`                                   |
| The API client or auth        | `bun run test:api` or `bun run test:auth`                        |
| Public names or TSDoc         | `bun run docs:check`, and `bun run dts:check` for declared types |
| A guide or a contributor page | `bun test docs-quality`                                          |
| A template                    | `bun run e2e`                                                    |

Before you open a pull request, run `bun run fix`, then `bun run verify`. `verify` runs `check`,
then `dts:check` and `e2e`:

1. Type-check: `bun run typecheck`.
2. Lint with zero warnings: `bun run lint`.
3. Unused code: `bun run knip`.
4. API docs: `bun run docs:check`. Every public export must have TSDoc and every link must
   resolve; TypeDoc runs on TypeScript 6 in `tools/docs`.
5. Format check: `bun run format:check`.
6. Unit tests with coverage: `bun run test:coverage`. Thresholds are 90% of lines and 90% of
   functions, set in `bunfig.toml`. Do not lower them to make a build pass. Coverage counts only the
   files that unit tests load, so it leaves out most page objects: `bun run test:pom` covers those.
7. Playwright suites: `bun run test:pom`, `bun run test:api`, `bun run test:auth` and
   `bun run test:examples`.
8. Build and emitted declarations: `bun run dts:check`. It builds, then compiles the compile-time
   `pom`, `api` and `auth` type tests against the declarations in `dist/`, with `skipLibCheck` off
   (`config/tsconfig.dts.json`).
9. End to end: `bun run e2e`.

`verify` does not build the documentation site. If you changed a guide, a sidebar or the docs
generator, also run `bun run docs:build`.

The unit tests also check the documentation:

- TypeScript samples compile against the package. A sample may leave out its surroundings, such as
  where `page` comes from, but a wrong import, method or argument fails.
- Relative links and heading anchors work, and images have alternative text.
- Each page has one title, no skipped heading level, and a language on every code block.
- Commands named in the contributor pages exist, and the [scripts table](#scripts) lists every
  script.

CI runs these checks on Ubuntu and Windows, with Firefox and WebKit on Ubuntu only. It also runs `bun run compat`: every case on Ubuntu, the
pnpm, Yarn and Bun cases on Windows, where `bun run e2e` covers npm. No job
runs on macOS, because GitHub is often short of Macs and then cancels the job: the maintainer runs
the checks on a Mac before a release. The
browser suites and `compat` start once the static checks pass, and none of them stops another, so one run shows every
failure on every system. Lint rejects what is known to differ between systems in a test, such as the
order of a folder or the `/` in a printed path: build expected paths with `join()`. On Windows, turn on Developer Mode before running the unit tests, because some of them
create symbolic links to files.

A pull request runs only the jobs that its files can affect, so a guide does not start the browser
suites. The rules are in [`tests/ci-rules.ts`](tests/ci-rules.ts). A file that no rule matches runs
everything, and so does every push to `main`.

`bun run test:targets` is separate because its first run needs the network. CI runs it with
the API suites, on Ubuntu and Windows. See `tests/targets/NOTICE.md` for what it downloads and under
which licences.

### Project Layout

```text
src/                     the package itself
  cli.ts                 command-line entry point (argument parsing and output only)
  index.ts               the root entry point: defineConfig, the tags and their types
  define-config.ts       Playwright's defineConfig, plus `api`, `apiOptions` and `ui`
  tags.ts                the built-in tags, defineTags and withTag
  generate/              what generate-api and generate-ui share: loading the config, writing files
  ui/                    the generate-ui command, loaded on demand by the CLI
  scaffold/              the starter generator behind the CLI
    options.ts           supported browsers and package managers, validation, defaults
    templates.ts         reads templates/ and fills in {{placeholders}}
    scaffold.ts          writes the rendered files to disk, refusing to overwrite
    add.ts               adds one layer to an existing project (add-command.ts runs it)
  pom/                   pw-booty-strap/pom: BasePage, BaseComponent, BaseLocator, fixtures
    atoms/               single controls such as Button
    molecules/           components that do one small job, such as TextField
    organisms/           components that hold or control other content, such as Table
    base/                BaseComponent, defineComponent and the shared component types
    templates/           BasePage and definePage
    fixtures/            the extended Playwright test (web, http) and WebFixture
    utilities/           the util toolkit (network waits and mocks) and a page's api client
    accessibility/       the accessibility fixture, which runs axe
    lighthouse/          the lighthouse fixture, which runs Lighthouse in a browser of its own
    page-tests/          what generated UI tests run: opening a page and its checks
  api/                   pw-booty-strap/api: typed client, fixtures, mocking
    client/              the typed client: requests, endpoints, filtering and errors
    types/               the types of the client, its definitions and test data
    generate/            the generate-api pipeline, loaded on demand by the CLI
      crud-tests/        writes the generated API tests and their data
    playwright/          the Playwright side of the client: the api fixture and mocking
      clean-up/          records what tests create, and deletes it
      test-data/         what generated tests share: their values and the records they test with
  auth/                  pw-booty-strap/auth: identities, token providers, shared token cache
  lib/                   small shared helpers, such as atomic file writes
  log/                   the leveled diagnostic logger (PW_BOOTY_STRAP_LOG)
  *.test.ts              unit tests, next to the module they cover
  **/testing/            helpers used only by tests, excluded from the published build
templates/               the generated project, file for file
  base/                  always generated
  pom/                   added by --pom (one folder per optional layer, named after its flag)
  yarn/                  added by --package-manager yarn: selects node_modules
  api/                   added by --api: an example schema (`api` goes into base's config)
  auth/                  added by --auth: tests/auth/ identities and an example spec
  tags/                  added by --pom or --api: tests/tags.ts
examples/                runnable consumer usage with two demo sites (`bun run test:examples`)
tests/                   end-to-end checks (unit tests live next to their module in src/)
  generated-project.ts   generates, installs and runs real projects (`bun run e2e`)
  compatibility.ts       tests the supported versions and package managers (`bun run compat`)
  prune-coverage.ts      keeps only the newest reports in coverage/ (`bun run test:coverage`)
  consumer-import.ts     packs this package and imports it like a user would (`bun run e2e`)
  quick-start.ts         follows the README's quick start word for word, for consumer-import.ts
  javascript-project.ts  adds the layers to a JavaScript project and tests it (`bun run e2e`)
  draft-examples.ts      drafts page objects from the example sites (`bun run test:drafts`)
  readme-links.ts        checks the links and contents of the packed package (`bun run e2e`)
  smoke.ts               helpers shared by the four scripts that run real projects
  child-environment.ts   the environment that those scripts give the commands they run
  ci-rules.ts            the rules for which CI jobs a pull request needs
  ci-plan.ts             applies them to the files that it changes
  page-object-library.ts a sample published library, type-checked against this package
  browser-projects.ts    the three browsers that the `pom` and `auth` suites run in
  suite-reporter.ts      how the Playwright suites report, here and on GitHub
  pom/                   Playwright specs for the page-object classes (`bun run test:pom`)
  api/                   typed API specs against a local server, and the fixture generator
    generated-tests.spec.ts  runs generated tests against a demo API, then with faults added on
                         purpose, each of which must fail the right test
    clean-up.spec.ts     runs test cases against a local API and checks what clean-up deletes
    .generated/          git-ignored output of generate-fixture.ts
  auth/                  Playwright specs for the auth module (`bun run test:auth`)
  targets/               specs against pinned open-source pages (`bun run test:targets`)
    libraries/           component libraries, such as MUI and Vuetify, on small pages of ours
    sites/               whole pages from other projects: AdminLTE and Selenium
    harness/             downloads, checks and serves the pinned files
docs/                    user documentation (Markdown), read on GitHub, npm and the docs site
tools/lint/              ESLint and its plugins (see "Tooling notes")
tools/docs/              TypeDoc and the Docusaurus site (`bun run docs`, `docs:build`)
config/                  settings for tools that are given a path; the rest stay in the root
  tsconfig.build.json    builds src/ into dist/, without the tests (`bun run build`)
  tsconfig.dts.json      checks the public type tests against dist/ (`bun run dts:check`)
  typedoc.json           the API reference (`bun run docs`)
  knip.json              where the unused-code check looks (`bun run knip`)
tsconfig.json            the editor and `bun run typecheck`; the two above extend it
```

Unit tests sit next to the source they cover. Browser and integration specs live in
`tests/<suite>/`, and each Playwright suite keeps its own `playwright.config.ts` there. Put unit
test helpers in the feature's `testing/` directory. Shared unit test helpers live in
`src/lib/testing/`.

`tests/api/.generated/` is output: `bun run api:fixture` recreates it, so never edit it to fix a
failure. Change what produces it instead: the generator script `tests/api/generate-fixture.ts`,
its input `tests/api/fixtures/users-spec.yaml`, or the renderers in `src/api/generate/output/`.
The same applies to a generated starter project: fix its sources in `templates/`, not the copy.

### Templates and Examples

The repository has two folders of sample code, for different jobs:

|                        | `templates/`                                                       | `examples/`                                    |
| ---------------------- | ------------------------------------------------------------------ | ---------------------------------------------- |
| What it is             | The files the command copies into a new project                    | A finished test project to read                |
| How you use it         | You never open it: run the command                                 | Read it, and copy the parts you need           |
| What is in it          | The smallest starting point for each flag, with `{{placeholders}}` | Realistic journeys, page objects and test data |
| Shipped in the package | Yes                                                                | No: read it on GitHub or the docs site         |

In short, `templates/` is where your project starts, and `examples/` shows where it can go.

The examples guide walks through `examples/` file by file, in two pages:
[page objects and journeys](docs/examples.md), and
[identities and API tests](docs/examples-api.md).

### Editing the Templates

`templates/base/` is always generated. Each other folder in `templates/` is an optional layer,
named after the flag that adds it (`templates/pom/` for `--pom`,
`templates/api/` for `--api`, `templates/auth/` for `--auth`). A layer only adds files; it must
not contain a path that `base/` already has. To add a layer, follow
[Adding a flag and its layer](#adding-a-flag-and-its-layer). `templates/yarn/` is the exception: it
follows `--package-manager yarn`,
through `MANAGER_LAYERS`. `templates/tags/` is added with `--pom` or `--api`, whose config projects
use the tags.

Files are copied into the new project as they are, except for these placeholders:

| Placeholder                | Replaced with                                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{{name}}`                 | package name derived from the target directory                                                                                                              |
| `{{nodeEngine}}`           | this package's own `engines.node` range                                                                                                                     |
| `{{playwrightRange}}`      | the `@playwright/test` peer range in the root `package.json`                                                                                                |
| `{{reporter}}`             | list reporter for API or auth projects, HTML reporter otherwise                                                                                             |
| `{{trace}}`                | no trace for API or auth projects, a trace on the first retry otherwise; then `lighthouseOptions` with `--pom` and Chromium                                 |
| `{{exec}}`                 | the package manager's run command, e.g. `npx`                                                                                                               |
| `{{browsers}}`             | chosen browsers, space-separated                                                                                                                            |
| `{{projects}}`             | one `projects` entry per chosen browser; with `--api` or `--pom`, also projects chosen by tag                                                               |
| `{{extraDevDependencies}}` | `pw-booty-strap` with any layer; with `--pom`, `@axe-core/playwright` and, with Chromium, `lighthouse`; with `--api`, `zod` and the `@hey-api/*` generators |
| `{{configImports}}`        | with `--api` or `--pom`, `defineConfig` and `withTag` from this package and the project's `TAGS`; otherwise Playwright's `defineConfig`                     |
| `{{settings}}`             | the `api` setting with `--api` and the `ui` setting with `--pom`, which `add` prints too                                                                    |
| `{{extraScripts}}`         | the `api:generate` script with `--api`, `ui:generate` with `--pom`, and `generate` with both: see `generateScripts`                                         |
| `{{pageDataImports}}`      | the types that `page-data.ts` imports, which differ with `--api`                                                                                            |

`_gitignore` is written as `.gitignore`, because npm drops `.gitignore` files when publishing, and
`_yarnrc.yml` as `.yarnrc.yml`, so that Yarn does not read the template as its own config.
The root manifest supplies the Playwright, Zod and `@hey-api/*` peer ranges and the toolkit version.
`templates/base/package.json` supplies the TypeScript and Node type ranges. After changing
any template, run `bun run e2e`. Templates use Playwright's own 2-space style and are skipped by
Prettier and Knip. ESLint checks only their example specs, with the Playwright rules.

#### Adding a Flag and Its Layer

Work through these in order, using `--api` as the fullest existing example.

1. Create `templates/<flag>/`. It may only add files: rendering fails if a path is already used by
   `templates/base/` or another layer. A new placeholder needs a value in `placeholderValues` in
   `src/scaffold/templates.ts`.
2. In `src/cli.ts`, describe the flag in the `HELP` text, including the `add` usage line, and
   declare it in `OPTIONS`.
3. In the same file, forward the parsed value to `resolveOptions`. If the new project needs an
   extra command, add it to the steps in `printNextSteps`.
4. In `src/scaffold/options.ts`, add a boolean of the same name, with TSDoc, to both `IRawOptions`
   and `IScaffoldOptions`.
5. In `resolveOptions` in that file, set its default (the existing layers are `false`).
6. In `src/scaffold/templates.ts`, list it in `OPTIONAL_LAYERS`. This also makes the new project
   depend on `pw-booty-strap`, because `needsOwnPackage` is true for any listed layer. When
   the CLI runs from a checkout, the printed steps also [install your copy](#install-from-a-checkout).
   A layer that does not use the package needs `needsOwnPackage` changed.
7. Decide the rest of `placeholderValues` in the same file. Other dependencies go in
   `extraDevDependencies` (`--pom` adds `@axe-core/playwright` and `lighthouse`, and `--api` adds `zod` and the
   generators, using the root peer ranges), scripts in
   `extraScripts`, and a layer that sends credentials must join `sendsCredentials` so that the
   project gets the list reporter.
8. Extend the tests: defaults in `src/scaffold/options.test.ts`, files, dependencies and reporter in
   `src/scaffold/templates.test.ts`, and the flag list in `src/cli.test.ts`. In
   `tests/generated-project.ts`, add a project with the flag alone and add the flag to the combined
   project. Add it to the combined flags in `tests/compatibility.ts` too.
9. A listed layer also works with `add <flag>`, alone or with others. In `planAddition` (`src/scaffold/add.ts`), check
   what it reports: only the scripts of `generateScripts` are passed on, and every layer except `pom` asks
   for the auth folder to be ignored. Cover it in `src/scaffold/add.test.ts`.
10. Add the flag to the command reference in `docs/getting-started.md` and, for a feature guide, the table
    in the root `README.md`.

Check the layer alone and combined with the others, and that a project without it is unchanged:
`bun test src/cli.test.ts src/scaffold`, then `bun run e2e`.

### Documentation

User guides are Markdown files in `docs/`, linked from the root `README.md`. The same files feed
the Docusaurus site in `tools/docs`, with the generated API reference beside them. Keep the root
README short and put detail in a guide. Use relative links between guides so they work on GitHub
and on the site. See `tools/docs/README.md` for the site.

### Maintenance

- **A new version of Playwright, axe, Lighthouse or Zod.** Dependabot raises only `devDependencies`. Raise the range
  in `peerDependencies` only to drop old versions, then update the table in
  [Supported Versions](docs/stability.md#supported-versions): `src/supported-versions.test.ts` compares
  them.
- **A new `@hey-api` prerelease.** Move both packages together, to the same version in
  `devDependencies` and `peerDependencies`, and in that table. Read the notes on `js-yaml` in
  [`.github/dependabot.yml`](.github/dependabot.yml) first. Then check whether each workaround in
  `src/api/generate/analyse/hey-api-patches.ts` is still needed, and run `bun run verify` and
  `bun run compat`.
- **A new lowest Node.** Change `engines.node` in `package.json` and `src/lib/node-version.ts`, then
  correct the pages that `src/supported-versions.test.ts` lists.
- **A bad release.** Publish a fixed patch version, then mark the bad one with
  `npm deprecate pw-booty-strap@<version> "<what is wrong, and which version to use>"`. Do not unpublish
  it: that breaks projects that already use it, and its number can never be used again.

### Tooling Notes

Bun is the development baseline; the shipped CLI targets Node. TypeScript 7 does the
type-checking and build. typescript-eslint does not yet support TypeScript 7 (peer range
`<6.1.0`), so `tools/lint` is a separate workspace with its own TypeScript 6.0.x used **only** for
type-aware lint rules (`bunfig.toml` uses the isolated linker to keep the two copies apart).
Remove this once typescript-eslint supports TypeScript 7.

`overrides` in `package.json` replaces four packages that Docusaurus installs in versions with known
vulnerabilities. It changes only this repository, never a project that installs the package. Remove an
entry once `bun audit` stays clear of that package without it.

### Code Style

- Prettier owns formatting: single quotes, 100 columns, 4 spaces. Run `bun run fix`.
- ESLint's rules are in `tools/lint/eslint.config.mjs`. In VS Code, install the ESLint extension and
  put this in `.vscode/settings.json`, which is yours and ignored by Git:

    ```json
    {
        "js/ts.tsdk.path": "node_modules/typescript",
        "eslint.nodePath": "tools/lint/node_modules",
        "eslint.options": { "overrideConfigFile": "tools/lint/eslint.config.mjs" }
    }
    ```

- A utility extends Playwright and never repeats it. Before adding a helper, check that no Playwright
  call already does the same in one line. `util.network.wait.forResponse` stays, because it also waits
  for a status and explains a timeout.
- Export a type only when a user has to write it, or when TypeScript may have to write it in the
  declaration files of a team that publishes its page objects. Users can reach the rest without an
  import: see [Types Without Importing Them](docs/components.md#types-without-importing-them).
  `tests/consumer-import.ts` fails with TS2883 when a type that such a team needs is not exported.
- Naming: `UPPER_SNAKE_CASE` constants, `camelCase` functions, `PascalCase` classes, an `I` prefix
  for interfaces and a `T` prefix for type aliases. Class files are named after the class
  (`TokenStore.ts`); other files are `kebab-case`.
- Every declaration in `src/` has a concise British-English TSDoc comment.
- No `any`, unsafe casts, non-null assertions (`!`), `@ts-ignore` or blanket lint disables.
- Use the logger in `src/log`, never `console` or `process.stdout`/`process.stderr` directly.
  Never log credentials.

### What a Meaningful Test Is

- It asserts behaviour that a user can observe, not how the code is written.
- One behaviour per test, with a title that says which.
- Every bug fix comes with a regression test that fails without the fix.
- No `.only` or `.skip`, and no sleeps or fixed waits. Lint enforces this.
- It passes on every operating system. Do not call a shell or a `.bin` script. Compare file modes
  through `expectedMode` in `src/lib/testing/`, link folders
  with the `'junction'` type, and delete temporary folders with `removeFolder`, also in
  `src/lib/testing/`, because Windows can hold on to a file for a moment.
- No network. Use local fixtures and local servers only. `test:targets` downloads its pinned files
  before the run, and its tests then block every non-loopback browser request.

### Pull Requests

This project is maintained by one person in spare time, so a reply may take a while, and work that is
out of scope may be closed.

- Open an issue before a large pull request, to agree on the change first.
- Keep each pull request to one change.
- Add a line to the top section of `CHANGELOG.md` for a change that users will notice.
- A pull request may change at most **20 files** and **500 lines** (added plus deleted). The
  `Pull request size` check in [`ci.yml`](.github/workflows/ci.yml) fails above that. `bun.lock` and
  `examples/tests/generated/` are not counted, and a binary file counts as one file and no lines.

### Commits and Releases

Open a pull request against `main`. CI must pass and the maintainer merges.

A published version can never be published again, so every release needs a new one. Before 1.0, use
`patch` for fixes and `minor` for anything that can break a project (see
[Before 1.0](docs/stability.md#before-10)). A new version of the `@hey-api` packages is always a
`minor`: they are pinned exactly, so npm would refuse the update in every project with an API layer.
The documentation site shows the version in `package.json`.

1. In a pull request, run `npm version minor --no-git-tag-version` (or `patch` or `major`), and give
   the version a section with its date in `CHANGELOG.md`. A unit test fails without the section.
2. Merge it, update your `main` and wait until CI has passed there. Then tag that commit, for
   example with `git tag v0.2.0 && git push origin v0.2.0`.
3. Wait for the [Release workflow](.github/workflows/release.yml). It checks that the tag matches
   `package.json` and that CI passed on `main` for that commit. It then packs the package, runs
   `bun run verify`, tests the packed file and stages that same file on npm.
4. Approve the staged version on [npmjs.com](https://www.npmjs.com) with two-factor authentication.

The workflow publishes through npm's trusted publishing, so no npm token is stored in GitHub. After
approving, install the new version from npm in an empty folder and run the
[quick start](README.md#quick-start).
