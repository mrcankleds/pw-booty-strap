# Troubleshooting

Fix a common problem or turn on debug logging. [Back to the index](README.md).

**On this page:** [Installing](#installing) · [Commands and Config](#commands-and-config) ·
[Schemas and Clients](#schemas-and-clients) · [Page Objects and Tests](#page-objects-and-tests) ·
[Generated Tests](#generated-tests) · [Sign-In Errors](#sign-in-errors) · [Debugging](#debugging)

## Installing

| You see                                                                              | What to do                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command not found: bun` / `node`                                                    | Add them to your `PATH` (see your shell profile).                                                                                                                                                                         |
| `Cannot find module 'pw-booty-strap/pom'`                                            | Run `npm install`. In a project you did not scaffold, run `npm install --save-dev pw-booty-strap @playwright/test` first.                                                                                                 |
| `404` for `pw-booty-strap` on install                                                | Check the spelling, and that your registry (`npm config get registry`) can reach the public npm packages.                                                                                                                 |
| Browser missing when running tests                                                   | Run the `install:browsers` script, or `npx playwright install <browser>`.                                                                                                                                                 |
| `Cannot find type definition file for 'node'` with Yarn                              | Plug'n'Play is not supported. Put `nodeLinker: node-modules` in `.yarnrc.yml` and install again.                                                                                                                          |
| `npm install` reports moderate vulnerabilities with the API layer                    | They come from `js-yaml`, which the `@hey-api` packages use to read the schemas that you choose. New npm projects get a fixed release. In another project, see [A Fixed js-yaml](#a-fixed-js-yaml).                       |
| `npm install` fails with `ERESOLVE` and names a `@hey-api` package                   | The project has another version than the one this package needs. Change to that one: see [Upgrading](api-testing.md#upgrading). If you need yours, and not `pw-booty-strap/api`, put `legacy-peer-deps=true` in `.npmrc`. |
| `npm install` fails with `ERESOLVE` and names `zod`                                  | API testing needs Zod 4, so upgrade Zod. If you need Zod 3, and not `pw-booty-strap/api`, put `legacy-peer-deps=true` in `.npmrc`.                                                                                        |
| `npm install` fails with `ERESOLVE` and names `lighthouse`                           | [Lighthouse checks](lighthouse.md) need at least Lighthouse 13.9.1, so upgrade it: `npm install --save-dev lighthouse@13`. If you need an older one, put `legacy-peer-deps=true` in `.npmrc`.                             |
| Yarn 1 says `The engine "node" is incompatible with this module` for `lighthouse`    | Upgrade to at least Node 22.19, or remove `lighthouse` from `package.json` and set `ui: { lighthouse: false }`.                                                                                                           |
| `npm install` fails with `ERESOLVE` and names `typescript-eslint`                    | `typescript-eslint` does not accept TypeScript 7 yet. `npx pw-booty-strap add lint` prints a command that installs version 6 for ESLint beside your version 7. See [TypeScript 7](linting.md#typescript-7).               |
| `yarn dlx` or `yarn install` finds no version of `pw-booty-strap` that is old enough | Yarn waits a day before it uses a new release. Try again the next day, or use `npx`.                                                                                                                                      |

### A Fixed js-yaml

The advisory is about YAML merge keys, which the generator does not read, so it does not affect you. To get rid
of the message, add this and install again. For npm, or Bun 1.5 and later, in `package.json`:

```json
"overrides": { "@hey-api/json-schema-ref-parser": { "js-yaml": "^5.6.2" } }
```

For Yarn, also in `package.json`:

```json
"resolutions": { "@hey-api/json-schema-ref-parser/js-yaml": "^5.6.2" }
```

For pnpm, in `pnpm-workspace.yaml`:

```yaml
overrides:
  '@hey-api/json-schema-ref-parser>js-yaml': ^5.6.2
```

## Commands and Config

| You see                                                                          | What to do                                                                                                                                     |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `Refusing to overwrite existing files`                                           | Nothing was written. Pick an empty directory, or move or rename the listed files. To extend a project, use `add pom`, `add api` or `add auth`. |
| `Unknown option --<name>. Did you mean --<name>?` or `Unknown option '--<name>'` | Correct the flag. Run the command with `--help` to list them.                                                                                  |
| `Refusing to write through the symbolic link`                                    | Replace the link with a real file or folder, or configure a path without links.                                                                |
| `This command needs Node 22.18 or newer`                                         | Upgrade Node, then run `npm run api:generate` or `npm run ui:generate` again.                                                                  |
| `Config file not found`                                                          | Run the command in the folder that holds your `playwright.config.ts`, or pass `--config <path>`.                                               |
| `playwright.config.ts has no api`, or `not through this package's defineConfig`  | Import `defineConfig` from `pw-booty-strap` and list your APIs. See [Configuration](api-testing.md#configuration).                             |
| `Could not load …/playwright.config.ts`                                          | `generate-api` loads the config with Node, which allows less than Playwright. See [Configuration](api-testing.md#configuration).               |
| `was not found by the project service` from ESLint                               | Your `tsconfig.json` has to include the files that ESLint checks. See [Linting](linting.md#changing-the-config).                               |

## Schemas and Clients

| You see                                                                          | What to do                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `generate-api needs packages that are not installed`                             | Run the install command printed under the message, then `generate-api` again. In a project without API support, `npx pw-booty-strap add api` lists what to install.                                                  |
| `Using the snapshot docs/api-schema/snapshots/<slug>.json`                       | The schema URL could not be reached, so the saved snapshot was used. Expected with `--offline`. Check the URL and rerun.                                                                                             |
| `Unsupported OpenAPI version 3.2.0`                                              | Update this package: 0.4.0 and later read it. See [OpenAPI 3.2](backends.md#openapi-32).                                                                                                                             |
| `<url> did not return JSON or YAML`                                              | The address answers with something else, often a page that displays the schema. Use the address of the [document itself](backends.md#connect-your-api).                                                              |
| `<schema> has YAML merge keys (<<), which are not supported`                     | What they copy is missing from the client and the tests. Write it out at the places named, or use a `$ref`. See [YAML Merge Keys](backends.md#yaml-merge-keys).                                                      |
| `fetch failed: ECONNREFUSED` from `generate-api`                                 | Nothing answers at the schema URL. Start your backend, and check the port.                                                                                                                                           |
| `fetch failed: DEPTH_ZERO_SELF_SIGNED_CERT`, or another code about a certificate | Node.js does not trust the certificate of the server. See [Development Certificates](backends.md#development-certificates).                                                                                          |
| `<url> answered 401` or `403` from `generate-api`                                | The schema needs a sign-in, or the identity may not read it. Set `schema: { url, identity }`, or pass `--offline` to use the last snapshot. See [Schemas Behind a Sign-In](api-testing.md#schemas-behind-a-sign-in). |
| `Refusing to replace docs/api-schema/snapshots/<slug>.json`                      | `generate-api` did not write that file, so it may be yours. Move it out of `snapshots/`, or delete it and run the command again.                                                                                     |
| `There is no identities file at <path>`                                          | Correct `apiOptions.identities`. Remove the setting if the project has no identities: then no permission tests are written.                                                                                          |
| `Left tests/api/<slug>/index.ts alone`                                           | The file lacks the generator's header, so it was edited by hand. Move it aside to let the generator rewrite it.                                                                                                      |
| `The API "<slug>" has no endpoint`                                               | Use one of the paths that the message lists. If the schema changed, run `npm run api:generate` again.                                                                                                                |
| `The API "<slug>" is not known to this page`                                     | Import `test` from `tests/api/index.ts`. If the API is new, add it to `api` in `playwright.config.ts` and run `npm run api:generate`.                                                                                |
| `failed: an unrecognised error` from a typed call                                | Run with `DEBUG=pw:api` to see Playwright's log. It can contain secrets, so do not share it.                                                                                                                         |
| A redirected call lost its cookies or headers                                    | It left the API's origin. See [Credentials](api-testing.md#credentials).                                                                                                                                             |

## Page Objects and Tests

| You see                                                                         | What to do                                                                                                                                                                          |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strict mode violation`                                                         | Make the locator identify one element. When several containers have the same controls, use [`within`](page-objects.md#look-only-inside-a-container) to give their locators a scope. |
| `Unknown option "<name>". Check its spelling, or remove it.` when type-checking | A component configuration has a key that the component does not accept. Correct or remove it.                                                                                       |
| `<Component> is not on the page`                                                | The component's root matched nothing. Check the locator you gave it and that the page or panel holding it is shown. See [Page Objects](page-objects.md).                            |
| `<Component> is not open` or `Menu is not open: call open() first`              | Open it first, with `open()` or the action in your app that shows it, then assert or close.                                                                                         |
| `<Component> has no item "<name>". Configured: …`                               | A name in your test is misspelt. Use one of those listed, and run `tsc --noEmit` to find others.                                                                                    |
| `DatePicker heading "…" is not within 240 months of …`                          | The calendar writes months in another way or language. Correct the `lang` of the page, or set [`monthLabel`](components.md#date-pickers).                                           |
| `<address> sent the visitor to …, so nothing was written`                       | `draft` opened a page that is for somebody who is signed in. Say who with `--identity`. See [Draft a Page](page-objects.md#draft-a-page-from-your-site).                            |
| No HTML report in an `--api` or `--auth` project                                | It is opt-in, as it can hold secrets. See [API Testing](api-testing.md#notes).                                                                                                      |

## Generated Tests

| You see                                                                                   | What to do                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ``Generated tests create data. Set `cleanUp: true` as well, to delete it.``               | Add `cleanUp: true` to `apiOptions`, or remove `generateTests`. See [Generated API Tests](generated-tests.md).                                                                                                                                           |
| A generated test is skipped                                                               | Its skip reason, shown in UI mode, often says what to add to `tests/api/<slug>/test-data.ts`. There is no need to generate again. See [Generated API Tests](generated-tests.md).                                                                         |
| A generated test fails because the API answers another status than the schema declares    | Correct the schema, then run `npm run api:generate`, or correct the API. If the API refuses with another status on purpose, set [`refusals`](generated-tests.md#refusal-statuses). To leave the test out, list its title under `skip` in `test-data.ts`. |
| `<api> <endpoint> (<id>) was not deleted: <reason>`                                       | The item may still be there. Fix what the reason says, then run `npx pw-booty-strap clean-up`. See [Cleaning Up](cleaning-up.md).                                                                                                                        |
| `… may have something left that a request created at <time>: its identifier is not known` | Look for the item and delete it by hand. See [Cleaning Up](cleaning-up.md).                                                                                                                                                                              |
| `Accessibility checks need @axe-core/playwright`                                          | Run `npm install --save-dev @axe-core/playwright`, or leave the checks out with `ui: { accessibility: false }`. See [Accessibility](accessibility.md).                                                                                                   |
| `Lighthouse checks need lighthouse`                                                       | Run `npm install --save-dev lighthouse`, or set `ui: { lighthouse: false }` and run `npm run ui:generate`. See [Lighthouse](lighthouse.md).                                                                                                              |
| `Lighthouse opened <address>, but was sent to <address>`                                  | Lighthouse can only check a page that opens by its address. If a test clicks its way there, set `lighthouse: false` for the page in `page-data.ts`.                                                                                                      |
| `<Page> sent the visitor from … to …`                                                     | If the page is for somebody else, set `identity` for it in `page-data.ts`. If its address alone is not enough, set `open`. See [Generated UI Tests](generated-ui-tests.md).                                                                              |
| `These parts of <Page> should be visible`                                                 | If a part is on the page, it may have lost its label or been renamed: correct the page, or the part in your page object. If it appears only later, add it to `hiddenAtFirst` of that page in `page-data.ts`.                                             |
| `<Page> should not scroll sideways on a screen of … pixels wide`                          | Let the elements that the message names wrap, or scroll in a box of their own. To leave the test out for that page, set `smallScreens: false` in `page-data.ts`. See [Small Screens](generated-ui-tests.md#small-screens).                               |
| `The Tab key should reach these parts of <Page>`                                          | Make each one a `button`, or a link with an `href`. If the keyboard has another way, add it to `keyboard: { ignore: […] }` in `page-data.ts`. See [Keyboard](generated-ui-tests.md#keyboard).                                                            |
| `The Tab key should not get stuck on <Page>`                                              | Let the Tab key leave the element that the message names. Editors often keep it for themselves: give them another key for indenting. See [Keyboard](generated-ui-tests.md#keyboard).                                                                     |
| `<Page> should name each missing field when its form is empty`                            | Link the message to its field: give the message an `id`, and name that in `aria-describedby` of the field. If a field may stay empty, take it out of `form.required` in `page-data.ts`. See [Forms](generated-ui-tests.md#forms).                        |
| `Every link and image should lead somewhere`                                              | Correct the address on the page that the message names. If it is meant to answer like that, add its path to `ui: { links: { ignore: […] } }` in your config for the next run. See [Links and Images](generated-ui-tests.md#links-and-images).            |
| `Somebody without a sign-in should not see <Page>`                                        | The page, or the part that the message names, is open to strangers. If that is right, change `needsSignIn` for that page in `page-data.ts`. See [Pages That Need a Sign-In](generated-ui-tests.md#pages-that-need-a-sign-in).                            |
| `No tests for <Class>: nothing says where to find them`                                   | Give a page a `path` or a `goto()` without arguments, or set `open` for it in `page-data.ts`. Ignore it for components and base classes. See [Supported Classes](generated-ui-tests.md#supported-classes).                                               |
| `No project in the config runs tests tagged @ui. Name one with --project.`                | Check the `grep` and `grepInvert` of your projects, or run `generate-ui --project <name>`.                                                                                                                                                               |

## Sign-In Errors

| You see                                                                                         | What to do                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Missing environment variable <NAME>`                                                           | Set it in your shell or CI, or load a `.env` file. See [Environment Files](authentication.md#environment-files).                                                               |
| `This test has no API identity`                                                                 | Choose one with `test.use({ identity: { api: "<name>" } })`, set `defaultApiIdentity`, or use `auth.as("<name>")`.                                                             |
| ``The `identity` option says who API calls run as``                                             | `identity` was given a bare name. Say which side it is for, as in `{ ui: "<name>" }`. See [Choosing an Identity](authentication.md#choosing-an-identity).                      |
| `The login of the identity "<name>" failed`                                                     | Correct the step that the message names in your `uiLogin` function. Run with `--headed` to watch it.                                                                           |
| `The login of the identity "<name>" did not finish within <n> ms`                               | End the login by waiting for something that appears once signed in, or raise the tests' `timeout`.                                                                             |
| Tests start signed out, although the login worked                                               | The site may keep its login in `sessionStorage`. See [Logins in Session Storage](authentication.md#logins-in-session-storage).                                                 |
| `The secret of totp() is not Base32`                                                            | Use the key that the site shows beside its QR code, not a code from the app.                                                                                                   |
| `` `passkeys` in `uiLogin` needs @playwright/test 1.65 or later ``                              | Update Playwright, or sign in with a password.                                                                                                                                 |
| A login continues as the previous user                                                          | Give the user and password to `uiLogin` as inputs. See [Logging in Through the UI](authentication.md#logging-in-through-the-ui).                                               |
| `It has failed 3 times in this run, so it was not tried again`                                  | Correct the password or the step that the message names. A corrected input starts again at once. See [Logging in Through the UI](authentication.md#logging-in-through-the-ui). |
| `The token of the identity "<name>" is not available: <reason>`                                 | Fix what the reason says, such as a missing variable or a wrong client secret. A named credential is reported as `The credential "<credential>" of the identity "<name>"`.     |
| `The file "<path>" is damaged` (the `.salt` file)                                               | Delete the identities folder that the message names, then run the tests again. It holds only saved logins and tokens.                                                          |
| `Timed out waiting for` a lock                                                                  | If no other test run is using the lock file that the message names, delete it and try again.                                                                                   |
| `The identities directory "<path>" already exists and was not created by pw-booty-strap`        | Set `directory` to a new or empty folder, or remove its contents.                                                                                                              |
| `The .gitignore in the identities directory "<path>" is not the one that pw-booty-strap writes` | Saved logins could end up in Git. Set `directory` to a new folder, or make `*` the only line of that `.gitignore`.                                                             |
| A token error gives no description                                                              | Descriptions can echo secrets, so they are dropped. Look in the identity provider's logs.                                                                                      |

## Debugging

Diagnostic output is off by default. Set `PW_BOOTY_STRAP_LOG` to `silent`, `error`, `warn`,
`info` (default) or `debug`. Every command except `clean-up` also takes `--verbose`, which is the same
as `debug`:

```sh
npx pw-booty-strap my-tests --verbose --dry-run
npx pw-booty-strap generate-api --verbose
```

To set the variable for the current terminal, for example before running your tests:

| Shell              | Command                           |
| ------------------ | --------------------------------- |
| macOS, Linux       | `export PW_BOOTY_STRAP_LOG=debug` |
| Windows PowerShell | `$env:PW_BOOTY_STRAP_LOG='debug'` |
| Windows `cmd`      | `set PW_BOOTY_STRAP_LOG=debug`    |

Debug lines are prefixed `[pw-booty-strap:<scope>]` and go to stderr, so normal output
stays clean. They never contain credentials, headers or full URLs: API requests log only the
method, the path (without its query string), the matched operation and the names of the security
schemes used. An invalid `PW_BOOTY_STRAP_LOG` value prints one warning and falls back to
`info`.
