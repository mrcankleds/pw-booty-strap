# Get Started

Create a working Playwright Test project with one command, then write a test of your own site.
[Back to the index](README.md).

**On this page:** [Starting Points](#starting-points) · [Choosing a Setup](#choosing-a-setup) ·
[Requirements](#requirements) ·
[Create a Project](#create-a-project) ·
[Write a Test of Your Own Site](#write-a-test-of-your-own-site) ·
[Get Tests Written for You](#get-tests-written-for-you) · [Next Steps](#next-steps) ·
[Environment and Browsers](#environment-and-browsers) ·
[Project Structure](#project-structure) · [Safe by Default](#safe-by-default) ·
[Add to an Existing Project](#add-to-an-existing-project) · [Options](#options) ·
[Generate Everything](#generate-everything) ·
[Generate the API Client](#generate-the-api-client) · [Generate the UI Tests](#generate-the-ui-tests)

## Starting Points

| I want to…                                | Start here                                                                | Then                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Try Playwright, offline after the install | `npx pw-booty-strap my-tests --install`                                   | `cd my-tests`, then `npm test`                                         |
| Test my site with Playwright's locators   | `npx pw-booty-strap my-tests --url http://localhost:3000 --install`       | [Write a test](#write-a-test-of-your-own-site) that opens a page       |
| Get page objects and tests from my site   | `npx pw-booty-strap my-tests --pom --url http://localhost:3000 --install` | [Draft a page](#get-tests-written-for-you), then generate its tests    |
| Add to the Playwright tests I have        | `npx pw-booty-strap add pom --dry-run`                                    | Read the plan, then [run it](existing-projects.md) without `--dry-run` |
| Try a typed API client                    | `npx pw-booty-strap my-tests --api --install`                             | [Call the example API](api-testing.md#quick-start)                     |

Put your site's address in place of `http://localhost:3000`. You can add the other layers later.

## Choosing a Setup

`npm init playwright` is Playwright's own starter. It offers TypeScript or JavaScript, can add a
GitHub Actions workflow and can install the browsers. If a config and example tests are all you
need, use it.

This package adds three optional layers on top of the standard test runner:

| Layer          | Flag     | Import from           | Guide                               |
| -------------- | -------- | --------------------- | ----------------------------------- |
| Page objects   | `--pom`  | `pw-booty-strap/pom`  | [Page Objects](page-objects.md)     |
| API testing    | `--api`  | `pw-booty-strap/api`  | [API Testing](api-testing.md)       |
| Authentication | `--auth` | `pw-booty-strap/auth` | [Authentication](authentication.md) |

You can write your tests in TypeScript or JavaScript. A new project is TypeScript, so for JavaScript
[add the layers](existing-projects.md#javascript-projects) to a project of your own. For Python, this
package writes first page objects and tests: see [Python](python.md).

It is not the right choice for the lower-level `playwright` library, component testing or Yarn
Plug'n'Play. It is pre-1.0: see [Stability](stability.md). It installs packages and browsers only when
you ask it to, with [`--install`](#install-everything-at-once), and writes a GitHub Actions workflow
only when you run [`add ci`](ci-and-debugging.md#github-actions).

## Requirements

- Node.js 22.18 or newer, which the CLI runs on. `generate-api` and `generate-ui` also run on Bun
- npm, pnpm, yarn or bun for the project you generate

The tested versions are listed in [Supported Versions](stability.md#supported-versions).

## Create a Project

```sh
npx pw-booty-strap my-tests --install

cd my-tests
npm test
```

The new project has one example test, which passes without a network. For more browsers than Chromium,
add `--browsers chromium,firefox,webkit`. If you give no folder name, the project goes in the current
folder. At the end, the command prints how to go on with a test of your own site.

With another package manager, swap `npx` for one of these. The new project then uses that package
manager too, and the command prints the matching next steps.

| Package manager | Command                            |
| --------------- | ---------------------------------- |
| pnpm            | `pnpm dlx pw-booty-strap my-tests` |
| Yarn 2 or newer | `yarn dlx pw-booty-strap my-tests` |
| Bun             | `bunx pw-booty-strap my-tests`     |

Yarn 1 has no `dlx`, so use `npx pw-booty-strap my-tests --package-manager yarn`.

### Install Everything at Once

`--install` installs the packages, downloads the browsers that you chose and, with `--pom` or `--api`,
generates the first files. It shows each command, and does not run your tests. To see the commands
first, add `--dry-run`.

Without `--install`, nothing is installed. The command prints the steps, for you to run:

```sh
npx pw-booty-strap my-tests

cd my-tests
npm install
npx playwright install chromium
npm test
```

If a step of `--install` fails, it stops with exit code 1, keeps your files and prints the steps that
are left. On Linux, browsers can need system libraries, which it does not install. Playwright says so,
and `npx playwright install-deps` adds them.

## Write a Test of Your Own Site

If you created the project with `--url https://your-site.example`, step 1 is done.
1. Copy `.env.example` to `.env` and set `BASE_URL` to your site's address.

   ```dotenv
   BASE_URL=https://your-site.example
   ```

2. Create `tests/home.spec.ts`:

   ```ts
   import { expect, test } from '@playwright/test';

   test('the home page has a title', async ({ page }) => {
       await page.goto('/'); // the address is `baseURL` followed by this path
       await expect(page).toHaveTitle(/.+/);
   });
   ```

3. If your site runs on your own machine, start it. Then run the test:

   ```sh
   npx playwright test tests/home.spec.ts
   ```

Playwright reports the test as passed: your site opened and has a title. Now make the test yours.
Replace `/.+/` with words from your title, such as `/Acme/`, and add a step that your users take,
with `page.getByRole` to find what they click. With another package manager, use its command in place
of `npx`, such as `pnpm exec`, `yarn` or `bunx`.

### The Address of Your Site

In a new project, `--url` writes the address to `env.ts`, as the default of `BASE_URL`. A `BASE_URL` in
your shell, in CI or in `.env` wins over it. `--url` does not open the site, and it does not change where
your API tests send requests: that is each API's own [`baseUrl`](api-testing.md#configuration).
- Give the whole address, with `https://` or `http://`
- Leave out user names, passwords and anything from a `?` or `#` on. `env.ts` is a file that you
  share. For a site behind a browser login prompt, use Playwright's
  [`httpCredentials`](https://playwright.dev/docs/api/class-testoptions#test-options-http-credentials)
  and read the password from an environment variable
- If the address has a path, such as `https://example.com/shop/`, open pages with `./login`. Playwright
  takes `/login` as `https://example.com/login`

## Get Tests Written for You

With `--pom`, the package can write the first tests of a page. Put in your site's address, and one of
its pages in place of `/login`. If the site runs on your own machine, start it first. If you have a
`my-tests` folder already, choose another name.
1. Create the project, and draft a page object from the page:

   ```sh
   npx pw-booty-strap my-tests --pom --url https://your-site.example --install

   cd my-tests
   npx pw-booty-strap draft /login
   ```

   Give several addresses to draft several pages, or use `draft --links /` to pick from the pages that
   your home page links to.
2. Open the new file in `tests/pages/`. The names in it come from the page, so check that none is
   private before you commit it.
3. Have the tests written, and run them:

   ```sh
   npm run ui:generate
   npm test
   ```

The tests check that the page opens, shows its parts, fits on a small screen and can be used with a
keyboard, that its links work, and its accessibility, speed and SEO. If one fails, it may have found something to improve on your page. See
[Generated UI Tests](generated-ui-tests.md) for what is tested and how to turn parts off, and
[Draft a Page](page-objects.md#draft-a-page-from-your-site) for pages behind a sign-in.

If you already have a project without `--pom`, run `npx pw-booty-strap add pom` in it instead of
step 1, follow [what it prints](existing-projects.md), then run `draft`.

## Next Steps

- Organise UI tests: [Your First Page](page-objects.md#your-first-page)
- Add a layer to this project: [Existing Projects](existing-projects.md)
- Test your backend: [API Testing](api-testing.md)
- Run only some tests: [Tags](tags.md)
- Check your pages: [Accessibility](accessibility.md) and [Lighthouse](lighthouse.md)
- Sign in as different users: [Authentication](authentication.md)
- Run on CI: `npx pw-booty-strap add ci`. See [CI and Debugging](ci-and-debugging.md)
- See a finished test project: [Examples](examples.md)

## Environment and Browsers

A new project runs without changing any of these. Each setting has one place:

| To change                                  | Edit                                                                |
| ------------------------------------------ | ------------------------------------------------------------------- |
| The site or browsers for everyone          | `env.ts`, which `--url` and `--browsers` fill in                    |
| The site or browsers on your computer      | `.env`, a copy of `.env.example` that stays out of Git              |
| The site or browsers for one run, or in CI | The variables `BASE_URL` and `BROWSERS`, which win over `.env`      |
| Servers, projects and UI checks            | `playwright.config.ts`, with every option of Playwright             |
| The address of an API                      | Its `baseUrl` in `playwright.config.ts`, and not `BASE_URL`         |
| Passwords and other secrets                | Variables, which an [identity](authentication.md) reads when needed |

An empty value means the default from `env.ts`. To use Firefox on your computer:

```dotenv
# .env
BROWSERS=firefox
```

Name several with commas. A list from `env.ts`, such as `mobile`, counts as a name too:

```dotenv
# .env
BASE_URL=https://staging.example.test
BROWSERS=mobile, firefox
```

```ts
// env.ts
import { defineEnv } from 'pw-booty-strap';

export const ENV = defineEnv({
    BASE_URL: 'http://localhost:3000',
    BROWSERS: {
        default: ['chromium'],
        mobile: ['iPhone 15', 'Pixel 7'],
        all: ['chromium', 'firefox', 'webkit', 'iPhone 15'],
    },
});
```

Your editor completes the device names from your installed Playwright. Choose bundled engines
(`chromium`, `firefox`, `webkit`), installed `chrome` or `msedge` channels, or a Playwright device.
Choosing a browser does not install it, and the `install:browsers` script only installs those that the
project was made with. Install the underlying engine yourself, for example
`npx playwright install firefox webkit` for Firefox and iPhone. Then use `npx playwright test --list` to
see the resulting projects. `generate-ui` opens pages in
the default browser selection.

Pass `browsers: ENV.BROWSERS` to the toolkit's `defineConfig`, or pass an array such as
`browsers: ['chromium']` directly. Existing `projects` can sit alongside it if their names are
distinct. With `api` or `ui` configured, the generated API checks run once without a browser,
accessibility checks run in the first selected browser, and Lighthouse runs once if the selection
includes Chromium.

`defineEnv` looks for `.env` in the working directory. To use an app-independent file and resolve
it from an ES module, pass `{ file: new URL('.env.test', import.meta.url) }`. This also anchors the
file when the VS Code Playwright extension starts in a workspace that contains the config in a subfolder. A CommonJS module can
use `{ file: require('node:path').join(__dirname, '.env.test') }`. For runs launched from a subfolder,
also pass the config explicitly with `npx playwright test -c ../playwright.config.ts`.
Use `{ file: false }` to read only the existing process environment.

## Project Structure

```text
package.json            scripts: test, test:ui, typecheck, install:browsers
playwright.config.ts    one project per chosen browser, and more by tag with --pom or --api
env.ts                  typed site and browser defaults
.env.example            environment entries you can copy to .env
tsconfig.json           strict, noEmit
tests/example.spec.ts   self-contained example that passes offline
.gitignore
```

`--package-manager yarn` also adds `.yarnrc.yml`. The flags add these files:

| Flag     | Files                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--pom`  | `tests/pages/example.page.ts`, `tests/pages/index.ts`, `tests/pages/page-data.ts`, `tests/example-pom.spec.ts`, and `ui` in `playwright.config.ts` |
| `--api`  | `docs/api-schema/`, `tests/example-api.spec.ts`, and `api` in `playwright.config.ts`                                                               |
| `--auth` | `tests/auth/identities.ts`, `tests/auth/example-auth.spec.ts`                                                                                      |
| `--ai`   | `SKILL.md` in `.claude/skills/pw-booty-strap/`, `.agents/skills/pw-booty-strap/` or both                                                           |
| `--lint` | `eslint.config.mjs`, and a `lint` script                                                                                                           |

`--pom` and `--api` also add `tests/tags.ts`, and Playwright projects that choose tests by
[tag](tags.md). The `api` project (with `--api`) and the `accessibility` and `lighthouse` projects
(with `--pom`) run their tests once. The browser projects run everything else. `--pom` also adds
[`@axe-core/playwright`](accessibility.md) and [`lighthouse`](lighthouse.md) to `devDependencies`. The
`ui` setting names every check that you can [turn off](generated-ui-tests.md#every-check-in-one-config).

The generated files are plain Playwright and yours to edit.

A project made with `--api` or `--auth` turns off traces and the HTML report, because both can store
tokens: see [Traces and Reports](ci-and-debugging.md#traces-and-reports).

## Safe by Default

Existing files are never overwritten. If any target file, or any `playwright.config.*`, already
exists, nothing is written and the conflicts are listed. Use `--dry-run` to check first.

## Add to an Existing Project

In a project that has a `package.json`, `pw-booty-strap add pom api auth` adds the layers you name
and overwrites nothing: see [Existing Projects](existing-projects.md).

## Options

Run each command with `npx`, or your package manager's equivalent. The `[directory]` defaults to the
current one, and every command takes `--help`.

| Command or flag                                    | Meaning                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`pw-booty-strap [directory]`**                   | Create a project.                                                                                                                                |
| `--browsers`, `-b <list>`                          | Browsers to configure. Default `chromium`.                                                                                                       |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Default: the package manager that ran the command, otherwise `npm`.                                                                              |
| `--url <address>`                                  | The site to test, such as `https://staging.example.com`. Sets `baseURL`. See [The Address of Your Site](#the-address-of-your-site).              |
| `--install`                                        | Also install the packages and browsers, then generate. See [Install Everything at Once](#install-everything-at-once).                            |
| `--pom`                                            | Add page objects, generated UI tests, accessibility and Lighthouse checks. See [Page Objects](page-objects.md).                                  |
| `--api`                                            | Add typed OpenAPI support. See [API Testing](api-testing.md).                                                                                    |
| `--auth`                                           | Add token handling. See [Authentication](authentication.md).                                                                                     |
| `--lint`                                           | Add ESLint, to find mistakes such as a missing `await`. See [Linting](linting.md).                                                               |
| `--ai [list]`                                      | Add a skill for AI assistants: `claude`, `codex`, `copilot`, `cursor`, `gemini`. Asks when you name none. See [AI Assistants](ai-assistants.md). |
| `--learning`                                       | With `--ai`: the assistant explains its choices, and you write the assertions.                                                                   |
| `--dry-run`, `-n`                                  | Check for conflicts and list the files that would be created. Writes nothing.                                                                    |
| `--verbose`                                        | Diagnostic output. See [Troubleshooting](troubleshooting.md#debugging).                                                                          |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |
| `--version`                                        | Print the version.                                                                                                                               |
| **`pw-booty-strap add <layers> [directory]`**      | Add `pom`, `api`, `auth`, `lint`, `ci`, `ai` or several of them to a project you have. See [Existing Projects](existing-projects.md).            |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Which commands to print. Default: the one whose lockfile the project has.                                                                        |
| `--url <address>`                                  | The site to test. Goes in the files that `add` creates. If you have a config, it is also printed as a setting to add.                            |
| `--install`                                        | Also install the packages, but no browsers.                                                                                                      |
| `--ai [list]`                                      | As above. The same as `add ai`, but it can name the assistants.                                                                                  |
| `--learning`                                       | As above.                                                                                                                                        |
| `--dry-run`, `-n`                                  | Check for conflicts, and list the files and the steps that are left. Writes nothing.                                                             |
| `--verbose`                                        | Diagnostic output.                                                                                                                               |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |
| **`pw-booty-strap generate`**                      | Run `generate-api`, then `generate-ui`, for what your config lists. See [Generate Everything](#generate-everything).                             |
| `--offline`, `--project <name>`, `--config <path>` | As for the two commands below.                                                                                                                   |
| `--verbose`                                        | Diagnostic output.                                                                                                                               |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |
| **`pw-booty-strap generate-api`**                  | Write the typed API clients, and tests when `generateTests` is set.                                                                              |
| `--offline`                                        | Use the saved schema snapshots instead of downloading.                                                                                           |
| `--config <path>`                                  | The Playwright config with your APIs. Default `playwright.config.ts`, or `.js`, `.mts` and so on.                                                |
| `--verbose`                                        | Diagnostic output.                                                                                                                               |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |
| **`pw-booty-strap generate-ui`**                   | Write tests for your page objects. See [Generated UI Tests](generated-ui-tests.md).                                                              |
| `--config <path>`                                  | The Playwright config. Default `playwright.config.ts`, or `.js`, `.mts` and so on.                                                               |
| `--project <name>`                                 | The Playwright project to open pages in. Default: the first that runs `@ui` tests.                                                               |
| `--verbose`                                        | Diagnostic output.                                                                                                                               |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |
| **`pw-booty-strap draft <address...>`**            | Write first page objects from running pages. See [Draft a Page](page-objects.md#draft-a-page-from-your-site).                                    |
| `--name <name>`                                    | The name of the page object. Default: from the address.                                                                                          |
| `--links`                                          | List the pages that the address links to, and draft those that you pick.                                                                         |
| `--language <name>`                                | `typescript` or `python`. Default: `typescript`.                                                                                                 |
| `--folder <path>`                                  | Python only: the folder for the page objects.                                                                                                    |
| `--tests`                                          | Python only: write first tests for `pytest` too.                                                                                                 |
| `--base-url <url>`                                 | Python only: where your site is, to open it without a Playwright config.                                                                         |
| `--browser <name>`, `--storage-state <path>`       | With no config: the browser, and a login that Playwright saved.                                                                                  |
| `--identity <name>`                                | Who opens the page: one of your identities.                                                                                                      |
| `--project <name>`, `--config <path>`              | As for `generate-ui`.                                                                                                                            |
| `--verbose`                                        | Diagnostic output.                                                                                                                               |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |
| **`pw-booty-strap clean-up`**                      | Delete what stopped test runs left behind. See [Cleaning Up](cleaning-up.md).                                                                    |
| `--dry-run`, `-n`                                  | List what is left, deleting nothing.                                                                                                             |
| `--config <path>`                                  | The Playwright config with your APIs. Default `playwright.config.ts`, or `.js`, `.mts` and so on.                                                |
| `--help`, `-h`                                     | Show usage.                                                                                                                                      |

## Generate Everything

One command writes the API client first, then the UI tests, which can use it:

```sh
npx pw-booty-strap generate
```

- It runs the API part if your config has `api`, and the UI part if it has `ui`. It says what it skips
- If the API part fails, it stops
- Start your site first, unless the config has a `webServer`

A project made with both `--api` and `--pom` has it as a script: `npm run generate`. The next two
sections explain each part, and how to run it alone.

## Generate the API Client

`--api` adds an `api:generate` script to `package.json`. Run it before the first test, and again
after changing the config or the schema:

```sh
npm run api:generate
npm run api:generate -- --offline   # use the saved schema snapshots
```

It runs `pw-booty-strap generate-api`, whose [flags](#options) are above, on Node 22.18
or newer, or on Bun. It needs `zod` and the `@hey-api/*` generator packages. The generator packages
are optional peers, so only `--api` and `add api` install them: `--api` lists them in
`package.json`, and `add api` puts them in the install command it prints.

## Generate the UI Tests

`--pom` adds a `ui:generate` script, which writes tests for your page objects to
`tests/generated/ui/`. Start your site first, unless the config has a `webServer`:

```sh
npm run ui:generate
```

See [Generated UI Tests](generated-ui-tests.md).
