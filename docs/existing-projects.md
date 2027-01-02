# Existing Projects

Add page objects, typed API calls or sign-in to a Playwright Test project you already have.
[Back to the index](README.md).

**On this page:** [Two Ways to Start](#two-ways-to-start) · [Add Layers](#add-layers) · [Created Files](#created-files) ·
[Manual Changes](#manual-changes) · [The `test` to Import](#the-test-to-import) · [Test Folder](#test-folder) ·
[Conflicts](#conflicts) · [File Safety](#file-safety) · [Monorepos](#monorepos) ·
[JavaScript Projects](#javascript-projects) · [CommonJS Projects](#commonjs-projects) ·
[Adopting Page Objects](#adopting-page-objects)

## Two Ways to Start

**Write one page by hand.** Your config, fixtures and specs stay as they are. Install the package beside
Playwright Test, then import from it:

```sh
npm install --save-dev pw-booty-strap
```

```ts
// tests/login.spec.ts
import { expect, test } from '@playwright/test';
import { BasePage } from 'pw-booty-strap/pom';

class LoginPage extends BasePage {
    readonly path = '/login';
    readonly heading = this.page.getByRole('heading', { name: 'Sign in' });
}

test('shows the sign-in page', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await expect(login.heading).toBeVisible();
});
```

**Have tests written for you.** See what `add` would create and what is left to you, then run it again
without `--dry-run`:

```sh
npx pw-booty-strap add pom --dry-run
```

The page classes that you have can stay. One with a `page` and a `goto()` that takes no arguments gets
tests as it is: see [Supported Classes](generated-ui-tests.md#supported-classes).

## Add Layers

Run these in the folder that holds your project's `package.json`. Commit your work first, so that
the changes are easy to review.

```sh
npx pw-booty-strap add pom api auth --dry-run   # list the files and the steps, write nothing
npx pw-booty-strap add pom api auth
```

The layers are `pom`, `api` and `auth`. Name the ones you want, in any order. You get one
numbered list of what is left to do, with one install command for all of them. You can add another layer
later.

`add` takes three more names, alone or with layers:
- `lint` adds ESLint. If you have a linter, it writes nothing and says how that one can check your
  tests: see [Linting](linting.md)
- `ci` adds a GitHub Actions workflow that runs your tests: see
  [CI and Debugging](ci-and-debugging.md#github-actions)
- `ai` adds a skill that tells your AI assistant how to use this package: see
  [AI Assistants](ai-assistants.md)

To work on a project elsewhere, name its folder last: `add pom api packages/e2e`. If the folder is
itself called `pom`, `api`, `auth`, `lint`, `ci` or `ai`, write it as a path, such as `./api`. The flags are in the
[command reference](getting-started.md#options).

Without a `package.json`, `add` stops, unless the folder is part of a
[monorepo](#projects-without-a-packagejson). To start a new project, see
[Get Started](getting-started.md).

To set the address of the site you test too, add `--url https://staging.example.com`. It goes in the
files that `add` creates. If you have a config already, `add` also prints it as a setting for `use`. See
[The Address of Your Site](getting-started.md#the-address-of-your-site).

To install the packages too, add `--install`. It runs the one install command and nothing else, because
you change your config before anything can be generated. If your `package.json` lists a version that is
too old, it writes and installs nothing and says which one. Leave out `--install` to see the command
that updates it.

## Created Files

`add` only creates new files. It never edits an existing one.

| Name   | Files                                                                                                          |
| ------ | -------------------------------------------------------------------------------------------------------------- |
| `pom`  | `tests/example-pom.spec.ts`, `tests/pages/example.page.ts`, `tests/pages/index.ts`, `tests/pages/page-data.ts` |
| `api`  | `docs/api-schema/example.yaml`, `docs/api-schema/README.md`                                                    |
| `auth` | `tests/auth/identities.ts`, `tests/auth/example-auth.spec.ts`                                                  |
| `ai`   | `.claude/skills/pw-booty-strap/SKILL.md`, `.agents/skills/pw-booty-strap/SKILL.md` or both                     |
| `lint` | `eslint.config.mjs`, unless you have a linter                                                                  |
| `ci`   | `.github/workflows/e2e.yml` at the root of the repository, unless a workflow runs Playwright already           |

Each of the three layers also creates `env.ts` and `.env.example`, unless you have them: see
**Environment** under [Manual Changes](#manual-changes).

If your Playwright config has a `testDir`, the files go there instead of `tests/`: see
[Test Folder](#test-folder).

If your project has no Playwright config, `add` also creates `playwright.config.ts`, with the
settings of a new project. For `pom` and `api` it also adds `tests/tags.ts` for your own tags. The new
config runs the tests in `tests/`, so change its `testDir` if yours are elsewhere. A config counts as
yours when it is beside `package.json`, or when a script there names it with `-c` or `--config`.

It installs nothing unless you add `--install`, and never downloads browsers. It then prints what is left
to do. With a config
of your own, it does not create `tests/tags.ts`: see [Tags](tags.md) to add your own tags.

## Manual Changes

`add` prints these as numbered steps, in the order to do them, and leaves out what your project has
already. The last step generates, checks the types if you have a `typecheck` script, and runs the new
specs.

**Packages.** Run the install command that `add` prints, or let `--install` run it. Every layer needs
`pw-booty-strap`, `@playwright/test` and `@types/node`. `pom` also needs
`@axe-core/playwright`, for [accessibility checks](accessibility.md), and `lighthouse`, for
[Lighthouse checks](lighthouse.md). `api` also needs `zod` and
the two `@hey-api` generator packages, at exact versions. Packages that your `package.json` already lists
are left out of the command, unless they are older than the
[Supported Versions](stability.md#supported-versions). `add` names those, and the command updates
them. It cannot judge a tag or a compound range, such as `latest` or `>=1 <2`, so check those
yourself.

**Scripts.** After `add api`, add this to `scripts` in `package.json`, then run the script:

```json
"api:generate": "pw-booty-strap generate-api"
```

After `add pom`, add this one, and run it once you have a page object of your own:

```json
"ui:generate": "pw-booty-strap generate-ui"
```

With both layers, `add` also prints a script that runs the two in order. If you have a `generate` script
of another tool, it leaves that one alone and prints only the other two. If one of those names is taken
too, it shows the command to run instead:

```json
"generate": "pw-booty-strap generate"
```

**`.gitignore`.** Add the lines that `add` prints. `.env` can hold secrets, and after `add api` or
`add auth`, `playwright/.auth/` holds tokens and saved logins.

**Environment.** A layer creates `env.ts` and `.env.example` when those paths are free. It preserves
existing files, including environment modules with another extension, and names the settings to add.
If the app already uses `.env`, a newly added Playwright config starts with literal defaults.
Choose an explicit test file such as `.env.test` before importing the environment module into the config. See
[Environment and Browsers](getting-started.md#environment-and-browsers).

**Playwright config.** If you already had a config, the command prints the required settings and
leaves the file for you to edit. After `add pom` or `add api`, import `defineConfig` from
`pw-booty-strap`, keeping your existing Playwright settings. After `add api`, list your APIs:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    reporter: 'list',
    use: { trace: 'off' },
    api: { example: { schema: 'docs/api-schema/example.yaml' } },
    apiOptions: { cleanUp: true },
});
```

`cleanUp` deletes what your tests create through your APIs: see [Cleaning Up](cleaning-up.md). Leave
it out to keep that data. Add `generateTests: true` beside it for
[generated tests](generated-tests.md).

After `add pom`, the settings name the file of your page objects, for
[generated UI tests](generated-ui-tests.md). The projects run the accessibility and Lighthouse tests
once, not in every browser:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    ui: { pages: 'tests/pages/*.page.ts' },
    browsers: ['chromium'],
});
```

After `add api` or `add auth`, also turn off what can store tokens, as `reporter` and `trace` do in
the first config above. [CI and Debugging](ci-and-debugging.md#traces-and-reports) explains why.

**TypeScript.** Playwright runs `.ts` files without any setup, also in a
[JavaScript project](#javascript-projects). If you also type-check with `tsc`,
use `"module": "NodeNext"` (or `"moduleResolution": "Bundler"` with `"module": "ESNext"`), and
include the new files. The new files import each other with `.js` extensions.

**Browsers.** If none are installed yet, or `@playwright/test` was updated, run
`npx playwright install chromium`.

## The `test` to Import

Your specs can each import another one. The paths are for a spec in `tests/`:

| What a test needs                | Import `test` from                           | What to do first                                                                  |
| -------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------- |
| Only Playwright's `page`         | `@playwright/test`, or the fixtures you have | Nothing. Make a page object with `new LoginPage(page)`                            |
| `web`, to open page objects      | `pw-booty-strap/pom`                         | Nothing. Use `await web.open(LoginPage)`                                          |
| `api` for typed calls, and `web` | `./api/index.js`                             | Run `generate-api`, which writes that file                                        |
| Fixtures of your own too         | Your file, such as `./fixtures.js`           | [Extend one of the above](#adopting-page-objects), and export `test` and `expect` |

`generate-ui` chooses in the same way: the file that `ui.fixtures` in your config names, otherwise the
`test` of your APIs, otherwise that of this package. `page-data.ts` has to use the same one. `add` never edits a file that you
have, so if you add `api` after `pom`, change the import of `test` there to `'../api/index.js'` yourself.

## Test Folder

`add` loads your Playwright config to find its `testDir`, and puts the new files there, so Playwright
runs the new specs at once. With `testDir: './e2e'`, you get `e2e/pages/` and `e2e/auth/`. The
settings that `add` prints name the same folder:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './e2e',
    ui: { pages: 'e2e/pages/*.page.ts' },
    api: { shop: { schema: 'docs/api-schema/shop.yaml' } },
    apiOptions: { output: 'e2e/api', identities: 'e2e/auth/identities.ts' },
});
```

These paths start at the project's folder, not at `testDir`.

| Your config                                                                   | Where the files go                                        |
| ----------------------------------------------------------------------------- | --------------------------------------------------------- |
| Has a `testDir`                                                               | In that folder                                            |
| Has one only in its `projects`                                                | In the first of those folders                             |
| Has none, or one that is the whole project                                    | In `tests/`                                               |
| Has one that is the source of your app, `src` or `app`                        | In a `tests/` folder inside it                            |
| Has one outside the project, or one that cannot be read                       | In `tests/`, and `add` says why. Move them if you need to |
| Is elsewhere, and a script in `package.json` names it with `-c` or `--config` | In the `testDir` of that config                           |

If your config has a `testMatch`, rename the new specs to fit it.

## Conflicts

If any file of any layer already exists, `add` lists the files, writes nothing and exits with
code 2. If you have one of the layers already, leave it out. `--dry-run` reports the same. Move or rename your file, run `add` again, then merge the two
by hand. A symbolic link or a file where a folder is needed counts as a conflict too.

## File Safety

No command merges into a file, adds to one or replaces one that you wrote:

| Command          | What it does with files                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `pw-booty-strap` | Creates new files. If any exists, it writes nothing                                                        |
| `add`            | The same, and prints what to change yourself                                                               |
| `generate-api`   | Replaces and deletes only files that start with a "generated" comment                                      |
| `generate-ui`    | The same, in `generated/ui/` in your `testDir`, and the `index.ts` of a pattern in `ui.pages`              |
| `draft`          | Creates a new file for each page. If one exists, it drafts nothing. It also updates a generated `index.ts` |
- Do not edit a generated file: the next run replaces it. Your own values go in `test-data.ts` and
  `page-data.ts`, which are written once and then left alone
- If a file of yours has the name of a generated one, it is kept, and a warning says so. In the
  `generated/` folder of an API client, which is emptied each time, it stops the run instead
- With a schema URL, `docs/api-schema/snapshots/<name>.json` holds the snapshot, which each download
  replaces. A schema of your own in `docs/api-schema/` is never changed, also not after you switch that API to a URL

**An app without Playwright.** Give the tests a folder with its own `package.json`, so that nothing in
your app changes:

```sh
npx pw-booty-strap e2e
```

If your app uses Vitest or Jest, exclude that folder there. Both also run files that end in
`.spec.ts`.

## Monorepos

Run `add` in the package that holds the tests, or name it:

```sh
npx pw-booty-strap add pom packages/e2e
```

- The package manager comes from the nearest lockfile, so a lockfile at the root is found
- Only the `package.json` and `.gitignore` of that package are read. Put `playwright/.auth/` in
  that `.gitignore`: the same line in the root file does not cover a nested folder
- Run the printed commands, `api:generate`, `ui:generate` and your tests from that package's folder.
  Paths such as the generated files and the sign-in cache are relative to it
- Yarn Plug'n'Play is not supported. Set `nodeLinker: node-modules` in `.yarnrc.yml`

### Projects Without a package.json

Some monorepos, such as many Nx workspaces, have one `package.json` for all projects. Name the
project's folder in the same way:

```sh
npx pw-booty-strap add pom apps/shop-e2e
```

`add` uses the nearest `package.json` above, and prints which one to change. The folder needs a
`project.json` or a Playwright config, so that a mistyped name does not create a project.
- The new files go in the project's folder. Packages, scripts and the `.gitignore` line go beside that
  `package.json`
- The scripts enter the project's folder first, because the paths in your settings start there:

  ```json
  "ui:generate": "cd apps/shop-e2e && pw-booty-strap generate-ui"
  ```

- If another project has that script already, yours gets a longer name, such as
  `ui:generate:shop-e2e`
- Always start your tests from the same folder. Saved logins, and the list of data to
  [clean up](cleaning-up.md), are kept in `playwright/` in the folder where they start

## JavaScript Projects

Your config, page objects and specs can all be JavaScript, with `import` or `require`. The files that
this package writes are TypeScript. Playwright runs them as they are, so you need no `tsconfig.json`
and no build step.

No project yet? Run `npm init playwright@latest`, choose JavaScript, then [add a layer](#add-layers).

```js
// playwright.config.js
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    use: { baseURL: 'http://localhost:3000' },
    ui: { pages: 'tests/pages/index.js' },
});
```

```js
// tests/pages/index.js
import { BasePage, button, definePage } from 'pw-booty-strap/pom';

export class ShopPage extends definePage({
    path: '/',
    sections: { list: { buy: button('Buy') } },
}) {}

export class OfferPage extends BasePage {
    path = '/offer';
    heading = this.page.getByRole('heading', { name: 'Offer' });
}
```

```js
// tests/shop.spec.js
import { expect, test } from 'pw-booty-strap/pom';
import { OfferPage, ShopPage } from './pages/index.js';

test('buys the offer', async ({ web }) => {
    const offer = await web.open(OfferPage);
    await expect(offer.heading).toBeVisible();

    const shop = await web.open(ShopPage);
    await shop.list.buy.click();
});
```

- **The files from `add`.** They work as they are. To replace the example with pages of your own,
  delete `tests/example-pom.spec.ts` and the example's three files in `tests/pages/`. `generate-ui`
  writes a new `page-data.ts`
- **Settings that name a file.** The defaults end in `.ts`, so name yours if it is JavaScript:
  `pages: 'tests/pages/index.js'` in `ui`, and `identities: 'tests/auth/identities.js'` in
  `apiOptions`
- **Samples in these guides.** On the [documentation site](https://mrcankleds.github.io/pw-booty-strap/docs/),
  choose **JS** in the top bar to see them all in JavaScript. Elsewhere they are TypeScript: leave out
  `public`, `private`, `readonly`, `import type` lines and the types after a colon
- **Mistakes in your editor.** Names are completed in JavaScript too. To also have wrong names marked
  as you type, install `@types/node`, which `add` lists, and create this file:

```json
// jsconfig.json
{
    "compilerOptions": {
        "checkJs": true,
        "strict": true,
        "target": "ES2023",
        "module": "ESNext",
        "moduleResolution": "Bundler",
        "types": ["node"]
    },
    "include": ["playwright.config.js", "tests"]
}
```

## CommonJS Projects

A project without `"type": "module"` in `package.json` works; you do not need to convert it.
If you type-check it with `tsc`, leave `verbatimModuleSyntax` off, or `tsc` rejects the `import`
statements in the new files.

Your `playwright.config.ts` or `.js` needs no conversion either, whether it uses `import` or
`require`. The only changes to it are those that the `pom` and `api` layers ask for, described in
[Manual Changes](#manual-changes).

## Adopting Page Objects

There is no need to rewrite your suite. Page objects and components take an ordinary Playwright
`page` or `Locator`, so they work inside the tests you already have, beside your own page classes.

```ts
// tests/products.spec.ts
import { test } from '@playwright/test';
import { Pagination } from 'pw-booty-strap/pom';

test('moves to the second page', async ({ page }) => {
    await page.goto('/products');
    const pagination = new Pagination(page.getByRole('navigation', { name: 'Pages' }));

    await pagination.goTo(2);
    await pagination.expectCurrent(2);
});
```

The page classes you already have can get [generated tests](generated-ui-tests.md#supported-classes)
without a change. Export them from one file, and name it in `ui.pages`.

A sensible order:
1. Use a ready-made [component](components.md) where a test has fiddly locators.
2. Write new pages with `definePage`; see [Page Objects](page-objects.md).
3. Move old page classes across only when you next have to change them.

If your project extends `test` with its own fixtures, keep it. `withIdentities` adds sign-in to it,
and Playwright's `mergeTests` combines it with the generated API `test`:

```ts
// tests/fixtures.ts
import { mergeTests, test as base } from '@playwright/test';
import { withIdentities } from 'pw-booty-strap/auth';
import { IDENTITIES } from './auth/identities.js';
import { test as apiTest } from './api/index.js';

const ownTest = base.extend<{ shopName: string }>({ shopName: 'Demo' });

export const test = mergeTests(withIdentities(ownTest, IDENTITIES), apiTest);
```

`./api/index.js` exists once you have run `api:generate`. If it was generated after you added
`auth`, its `test` already includes your identities, so `withIdentities` is not needed there.
