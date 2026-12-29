# Contributing

Thank you for helping. mrcankleds created this project and maintains it alone, in spare time, so a
reply may take a while, and work that is out of scope may be closed. Open an issue before a large
change, to agree on it first.

To report a security problem, do not open a public issue: follow the [security policy](SECURITY.md).

## Setup

You need [Bun](https://bun.sh) 1.5.0 or newer, the development package manager and test runner (CI
[uses 1.5.0](.github/actions/setup/action.yml)), and Node.js 22.18 or newer, which the command itself
runs on. From a clean clone, this installs the dependencies and the browsers, then runs the unit tests
and the page-object specs:

```sh
bun install
bunx playwright install chromium firefox webkit
bun run test
bun run test:pom
```

- The page-object and sign-in suites run in all three browsers; the other suites need only Chromium.
  You install browsers yourself: local scripts report a missing one and do not download it, except
  `bun run e2e`, which downloads Chromium
- On Linux, add `--with-deps` to the install command for the system libraries
- On Windows, turn on Developer Mode, because some unit tests create symbolic links to files
- In VS Code, install the ESLint extension and put this in `.vscode/settings.json`, which is yours and
  ignored by Git:

    ```json
    {
        "js/ts.tsdk.path": "node_modules/typescript",
        "eslint.nodePath": "tools/lint/node_modules",
        "eslint.options": { "overrideConfigFile": "tools/lint/eslint.config.mjs" }
    }
    ```

## Making a Change

1. Find [where to start](#files-to-change). For something new, follow its recipe:
   [a component](src/pom/README.md#adding-a-component),
   [an auth provider](src/auth/README.md#adding-an-auth-provider) or
   [a flag and its layer](src/scaffold/README.md#adding-a-flag-and-its-layer).
2. Change it, with a [test](#writing-meaningful-tests) and the guide that describes it. Run
   `bun run typecheck` and the focused check from the table as you go.
3. Add a line to the top section of `CHANGELOG.md` if users will notice.
4. Run `bun run fix`, then `bun run verify`. It leaves out only `docs:build`, `test:targets` and
   `compat`, which [CI](#checks) adds.
5. Open a [pull request](#pull-requests).

### Files to Change

Start at the file that makes the decision, follow it through, then run the focused check.

| I want to change                       | Start here                                                                             | Follow through to                                                                                                                               | Focused check                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| A flag or default                      | [`src/cli.ts`](src/cli.ts)                                                             | `src/scaffold/options.ts`, then `src/scaffold/templates.ts`                                                                                     | `bun test src/cli.test.ts src/scaffold`              |
| What a new project gets                | [Editing the templates](src/scaffold/README.md#editing-the-templates)                  | `templates/`, then `src/scaffold/placeholders.ts`                                                                                               | `bun test src/scaffold` and `bun run e2e`            |
| Conflict detection or rollback         | [`src/scaffold/scaffold.ts`](src/scaffold/scaffold.ts)                                 | `planProject` and `scaffoldProject` in that file                                                                                                | `bun test src/scaffold/scaffold.test.ts`             |
| A template, atom, molecule or organism | [Page-object contributor rules](src/pom/README.md#rules-for-contributors)              | Its folder in `src/pom/`, then the `index.ts` of its level                                                                                      | `bun run test:pom <name>` and `bun run dts:check`    |
| Generated UI tests                     | [`src/ui/generate-ui.ts`](src/ui/generate-ui.ts)                                       | `src/pom/page-tests/`, which the generated tests run                                                                                            | `bun test src/ui` and `bun run test:pom`             |
| A setting for page tests               | [`src/define-config.ts`](src/define-config.ts)                                         | `src/ui/settings.ts` lists it, `src/ui/emit/emit-page-tests.ts` writes the test, then the table in `docs/generated-ui-tests.md`                 | `bun test src/ui src/scaffold`                       |
| A setting in `page-data.ts`            | [`src/pom/page-tests/types.ts`](src/pom/page-tests/types.ts)                           | `IPageOptions` there, `PageTests.ts` beside it, then the table in `docs/generated-ui-tests.md`                                                  | `bun test src/package/editor-completions.test.ts`    |
| A setting for APIs                     | [`src/define-config.ts`](src/define-config.ts)                                         | `src/api/config.ts` validates it, `src/generate/config-file.ts` loads it, then the tables in `docs/api-testing.md`                              | `bun test src/define-config.test.ts src/api`         |
| Generated API files                    | [`src/api/generate/generate.ts`](src/api/generate/generate.ts)                         | In `src/api/generate/`: `spec/` loads, `analyse/` interprets, `hey-api/` produces the SDK, `output/` renders and writes                         | `bun test src/api/generate`                          |
| Generated API tests                    | [`src/api/generate/crud-tests/emit-data.ts`](src/api/generate/crud-tests/emit-data.ts) | `endpoint-models.ts` and `specs/` beside it, then `docs/generated-tests.md`; generate the examples again                                        | `bun test src/api/generate` and `bun run test:api`   |
| Clean-up of test data                  | [`src/api/playwright/clean-up/`](src/api/playwright/clean-up)                          | `src/api/clean-up-command.ts`, then `docs/cleaning-up.md`                                                                                       | `bun test src/api/playwright` and `bun run test:api` |
| A live request or redirect             | [`src/api/client/client.ts`](src/api/client/client.ts)                                 | `src/api/client/fetch/playwright/fetch.ts`, then `src/api/client/fetch/transport/fetch-redirect.ts`                                             | `bun test src/api/client` and `bun run test:api`     |
| Identity selection on a page           | [`src/api/playwright/test.ts`](src/api/playwright/test.ts)                             | `src/auth/runtime/identity-sides.ts`, `src/auth/runtime/fixtures.ts`, `src/api/playwright/page-registry.ts`, then `src/pom/utilities/index.ts`  | `bun run test:auth`                                  |
| Token acquisition, caching or refresh  | [`src/auth/runtime/IdentityManager.ts`](src/auth/runtime/IdentityManager.ts)           | `src/auth/runtime/token-store/TokenStore.ts` and the chosen module in `src/auth/providers/`; for a token per API, `src/api/client/token-for.ts` | `bun test src/auth`                                  |
| Public names or TSDoc                  | [Code style](#code-style)                                                              | [The API reference](tools/docs/README.md#api-reference-generation), which is made from them                                                     | `bun run docs:check` and `bun run dts:check`         |
| A guide or a contributor page          | [`docs/`](docs/README.md)                                                              | [The documentation site](tools/docs/README.md), for a new guide or a sidebar                                                                    | `bun test docs-quality` and `bun run docs:build`     |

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
| Load an optional package only when it is needed                         | `src/package/optional-peers.test.ts`                                                                          |

### Trying Your Change in a Project

```sh
bun run build
node dist/cli.js ../my-tests --pom --api --auth
```

A checkout knows that it is one, so the steps this prints pack your copy and install that, not the one
on npm. In a project that exists, `node ../pw-booty-strap/dist/cli.js add <flag>` does the same.

- To pick up a later change, build again and repeat the printed steps from `npm pack`, with a new
  number in the file name. With the same name, npm, Yarn 1 and Bun keep the copy they installed before
- Keep the tarball with the project, or installing on another machine or in CI will fail

## Checks

| Script                      | What it does                                                                     |
| --------------------------- | -------------------------------------------------------------------------------- |
| `bun run verify`            | Every check for a pull request: `check`, then `dts:check` and `e2e`              |
| `bun run check`             | `check:static`, then the unit tests with coverage and the Playwright suites      |
| `bun run check:static`      | The checks without tests: types, lint, unused code, API docs, formatting         |
| `bun run fix`               | Corrects what ESLint can, then formats with Prettier                             |
| `bun run typecheck`         | Type-checks the package, examples and documentation site (TypeScript 7, strict)  |
| `bun run lint`              | ESLint, type-aware, zero warnings allowed; complexity at most 10 per function    |
| `bun run lint:size`         | Advisory: lists files over 600 lines (shown as warnings in the editor)           |
| `bun run knip`              | Finds unused files, exports and dependencies                                     |
| `bun run format`            | Prettier, writing changes                                                        |
| `bun run format:check`      | Prettier, checking only                                                          |
| `bun run test`              | Unit tests (`bun test`), no coverage                                             |
| `bun run test:coverage`     | Unit tests; fails below 90% of the lines or functions of a file, see `coverage/` |
| `bun run test:pom`          | Page-object specs in Chromium, Firefox and WebKit                                |
| `bun run test:api`          | Typed API specs against a local server                                           |
| `bun run test:auth`         | Sign-in specs against local servers, in Chromium, Firefox and WebKit             |
| `bun run test:examples`     | Generates the tests in `examples/` again and runs its suites                     |
| `bun run test:drafts`       | Drafts page objects from the example sites, then tests the drafts                |
| `bun run test:targets`      | Specs against pinned sites and component libraries; downloads once, then local   |
| `bun run build`             | Writes ESM and `.d.ts` files to `dist/`                                          |
| `bun run dts:check`         | Builds, then type-checks the public type tests against `dist/`                   |
| `bun run e2e`               | Generates, installs, type-checks and runs starter projects; imports the package  |
| `bun run compat`            | Supported versions and package managers (network, minutes); takes names of cases |
| `bun run docs`              | Generates the API reference with TypeDoc into `tools/docs/docs/api` (ignored)    |
| `bun run docs:check`        | Fails on a public symbol without TSDoc or a page, and on a broken `{@link}`      |
| `bun run docs:build`        | Builds the documentation site; broken links and anchors fail                     |
| `bun run docs:dev`          | Serves the documentation site locally while you edit                             |
| `bun run docs:serve`        | Serves the site that `docs:build` made, with its search                          |
| `bun run examples:generate` | Generates the examples' API clients (runs before other scripts)                  |
| `bun run targets:fetch`     | Downloads the pinned files for `test:targets`, once                              |
| `bun run api:fixture`       | Regenerates the API fixture if anything changed (runs before other scripts)      |

- Do not lower a threshold to make a build pass. Coverage counts only the files that unit tests load,
  so it leaves out most page objects, which `test:pom` covers
- The unit tests also check the documentation: samples compile against the package, links and anchors
  work, and the files, scripts and code that contributor pages name exist. A sample may leave out its
  surroundings, such as where `page` comes from
- [`tests/targets/NOTICE.md`](tests/targets/NOTICE.md) says what `test:targets` downloads, and under
  which licences

CI runs these checks on Ubuntu and Windows, with Firefox and WebKit on Ubuntu only, and adds `compat`,
`docs:build` and `test:targets`. A pull request gets only the jobs that its files can affect, by the
rules in [`tests/ci-rules.ts`](tests/ci-rules.ts).

### Failing Tests

- Run one Playwright spec: `bun run test:pom card --project=chromium`. Add `--headed` to watch
  it, `--debug` to step through it, or `--trace on` to record a trace
- Run one unit test by its name: `bun run test <path> -t "<part of the name>"`
- The `pom`, `api`, `auth` and `targets` suites write their results to
  `pw-booty-strap-<suite>-results` in the system's temporary folder. Open a trace with
  `bunx playwright show-trace <trace.zip>`
- Set `PW_BOOTY_STRAP_LOG=debug` to see what the package does

### Writing Meaningful Tests

- It asserts behaviour that a user can observe, not how the code is written
- One behaviour per test, with a title that says which
- Every bug fix comes with a regression test that fails without the fix
- No `.only` or `.skip`, and no sleeps or fixed waits. Lint enforces this
- It passes on every operating system. Do not call a shell or a `.bin` script. Sort what you read from
  a folder, build expected paths with `join()`, compare file modes through `expectedMode`, link folders with the `'junction'` type,
  and delete temporary folders with `removeFolder`, because Windows can hold on to a file for a
  moment. Both helpers are in `src/lib/testing/`
- No network. Use local fixtures and local servers only. `test:targets` downloads its pinned files
  before the run, and its tests then block every non-loopback browser request

## Code Style

- Prettier owns formatting: single quotes, 100 columns, 4 spaces. ESLint's rules are in
  `tools/lint/eslint.config.mjs`. `bun run fix` applies both
- Naming: `UPPER_SNAKE_CASE` constants, `camelCase` functions, `PascalCase` classes, an `I` prefix
  for interfaces and a `T` prefix for type aliases. Class files are named after the class
  (`TokenStore.ts`); other files are `kebab-case`
- Every declaration in `src/` has a concise British-English TSDoc comment
- No `any`, unsafe casts, non-null assertions (`!`), `@ts-ignore` or blanket lint disables
- Use the logger in `src/log`, never `console` or `process.stdout`/`process.stderr` directly.
  Never log credentials
- A utility extends Playwright and never repeats it. Before adding a helper, check that no Playwright
  call already does the same in one line. `util.network.wait.forResponse` stays, because it also waits
  for a status and explains a timeout
- Export a type only when a user has to write it, or when TypeScript may have to write it in the
  declaration files of a team that publishes its page objects. Users can reach the rest without an
  import: see [Types Without Importing Them](docs/components.md#types-without-importing-them).
  `tests/consumer-import.ts` fails with TS2883 when a type that such a team needs is not exported

## Project Layout

```text
src/                  the package itself, with each unit test next to what it tests
  cli.ts              the command line (argument parsing and output only)
  define-config.ts    Playwright's defineConfig, plus the settings of this package
  scaffold/           a new project, and `add` for an existing one: see its README
  generate/           what generate-api and generate-ui share: loading the config, writing files
  ui/                 generate-ui
  pom/                pw-booty-strap/pom, the page objects: see its README
  api/                pw-booty-strap/api
    client/           the typed client: requests, endpoints, filtering and errors
    generate/         generate-api, with the generated tests in crud-tests/
    playwright/       the Playwright side: the api fixture, mocking, test data and clean-up
    types/            the types of the client, its definitions and test data
  auth/               pw-booty-strap/auth, the identities: see its README
  lib/, log/          small shared helpers, and the logger
  docs/, package/     tests only: of the guides and their site, and of the package as a whole
  **/testing/         helpers for unit tests, left out of the build
templates/            what the command copies into a new project
examples/             a finished project to read, tested as a user would run it
tests/                the Playwright suites (pom/, api/, auth/, targets/) and the scripts of `e2e`,
                      `compat`, `test:drafts` and CI, which say at the top what they do
docs/                 the guides, read on GitHub, npm and the documentation site
tools/                ESLint (lint/) and the documentation site (docs/), each with its own packages
config/               settings for tools that take a path; the rest stay in the root
```

Some files are written by a script. Change what writes them, never the copy:

- `examples/tests/generated/` is in Git. After a change to a generator, run
  `bun run pretest:examples` and commit the result; CI fails when it is out of date
- `tests/api/.generated/` is not. It comes from `tests/api/generate-fixture.ts`, with
  `tests/api/fixtures/users-spec.yaml` as its input, and the renderers in `src/api/generate/output/`
- A project made by the command comes from `templates/`

## Pull Requests

- Open it against `main`. CI must pass, and the maintainer merges
- Keep it to one change, of at most **20 files** and **500 lines** (added plus deleted). The
  `Pull request size` check in [`ci.yml`](.github/workflows/ci.yml) fails above that. `bun.lock` and
  `examples/tests/generated/` are not counted, and a binary file counts as one file and no lines. A
  component and its spec can pass the limit, so open an issue first to agree how to split it

Releases and updates of what the package builds on are in [Maintaining](.github/MAINTAINING.md).
