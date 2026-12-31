# Versions and Stability

What can change between releases, what is supported and what is public.
[Back to the index](README.md).

**On this page:** [Before 1.0](#before-10) · [Supported Versions](#supported-versions) ·
[Upgrading](#upgrading) · [Public Imports](#public-imports) · [Limits](#limits)

## Before 1.0

This package has not reached 1.0, so its API can still change.
- A new minor version (`0.1` to `0.2`) may contain breaking changes
- A patch version (`0.1.0` to `0.1.1`) is meant for fixes and small improvements. The changelog says when
  you have to generate your tests again, as for 0.5.1

A range such as `^0.1.0` in `package.json` takes new patches, not new minor versions. Read the
[changelog](https://github.com/mrcankleds/pw-booty-strap/blob/main/CHANGELOG.md) before you upgrade,
then run your type check and tests.

The guides on GitHub and the documentation site describe the newest code, which may not be on npm yet.
Those for the version that you installed are in `node_modules/pw-booty-strap/docs`.

Files that `pw-booty-strap` wrote into your project are yours. Upgrading the package does not
change them. Generated API files change only when you run `api:generate`, and generated UI tests
only when you run `ui:generate`.

## Supported Versions

| What                                               | Supported                                                   | Tested                                       |
| -------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------- |
| Node.js                                            | 22.18 or newer                                              | 22.18, 24 and 26                             |
| TypeScript                                         | 6.0 or newer                                                | 6.0.3 and 7.1.2                              |
| JavaScript                                         | For your own files, with `import` or `require`              | Config, pages, specs, on Linux and Windows   |
| `@playwright/test`                                 | 1.57 up to, but not including, 2                            | 1.57.0, 1.60.0 and 1.66.1                    |
| `@axe-core/playwright` (accessibility checks only) | 4.14.1 up to, but not including, 5                          | 4.14.1                                       |
| `lighthouse` (Lighthouse checks only)              | 13.9.1 up to, but not including, 14, on at least Node 22.19 | 13.9.1                                       |
| `zod` (API testing only)                           | 4.0 up to, but not including, 5                             | 4.0.0 and 4.6.7                              |
| `graphql` (GraphQL APIs only)                      | 16.9 or newer, or 17                                        | 16.9.0 and 17.2.0                            |
| `@hey-api/openapi-ts`                              | `0.0.0-next-20260930190945` exactly (generation only)       | That version                                 |
| `@hey-api/json-schema-ref-parser`                  | `0.0.0-next-20260930190945` exactly (generation only)       | That version                                 |
| Python (only for what `draft` writes in it)        | 3.9 or newer                                                | 3.9, with Playwright 1.60                    |
| npm                                                | The one that comes with your Node                           | 10 and 11                                    |
| pnpm                                               | 10 or newer                                                 | 10 and 12                                    |
| Yarn                                               | 1, or 4 with `node_modules`                                 | 1.22 and 4.19                                |
| Bun                                                | 1.5, as a package manager                                   | 1.5.0. Playwright still runs on Node         |
| Browsers                                           | Chromium, Firefox and WebKit                                | See [Limits](#limits) for Firefox and WebKit |

The lowest supported Playwright and Zod versions are the oldest that pass this toolkit's own tests. With
Playwright 1.56 and older, table columns are not found by name. On Node 26, use Playwright 1.60 or
newer: `playwright install` never finishes with older versions there. The toolkit is developed with
the newest versions tested. For axe and Lighthouse, that is also the lowest supported version. Use the newest versions you can, for
their security fixes. New projects get the newest version in the range.

TypeScript 5.9 is not tested here, and may ask for a type that newer versions infer, as in
`sections: { list: (root: Locator) => … }`.

Yarn Plug'n'Play is not supported, so `--package-manager yarn` writes a `.yarnrc.yml` that selects
`node_modules`. `bun run compat` in this repository re-checks this table.

`generate-api` and `generate-ui` run on Node 22.18 or newer, and on Bun. The lowest supported Node
follows the oldest release line still maintained: Node 22 reaches its end of life on 30 April
2027, after which the minimum is due to move to 24.

`@playwright/test` provides the installed browser and device list. The axe, Lighthouse, Zod, `graphql` and
`@hey-api` peers are optional and used by their corresponding layers. `@axe-core/playwright` has its own licence, MPL-2.0. So does `lighthouse`,
Apache-2.0.

## Upgrading

The `@hey-api` packages are prereleases, pinned to exact versions, and each release of this package
accepts only the versions it was tested with. If you use API testing, upgrade all three in one
command. Upgrading this package alone makes npm fail with `ERESOLVE`.
1. See which versions the new release needs:

   ```sh
   npm view pw-booty-strap@latest peerDependencies
   ```

2. Install them together, putting in the versions shown:

   ```sh
   npm install --save-dev --save-exact pw-booty-strap@latest @hey-api/openapi-ts@<version> @hey-api/json-schema-ref-parser@<version>
   ```

3. Run `npx pw-booty-strap generate`, review the changes, then run your tests.

## Public Imports

Only these can be imported. Anything else, including paths inside `dist/`, is internal and can
change in any release.

| Import                        | Contents                                                            |
| ----------------------------- | ------------------------------------------------------------------- |
| `pw-booty-strap`              | Playwright configuration, typed environment settings and test tags. |
| `pw-booty-strap/pom`          | Page objects, components, accessibility and Lighthouse checks.      |
| `pw-booty-strap/api`          | The typed API client and its fixtures.                              |
| `pw-booty-strap/auth`         | Identities, tokens and saved logins.                                |
| `pw-booty-strap/package.json` | The package's manifest.                                             |

The `pw-booty-strap` command and its `generate`, `generate-api`, `generate-ui`, `draft`,
`clean-up` and `add` subcommands are public too. The package is ES modules only.

## Limits

- Yarn Plug'n'Play is not supported
- This package's page-object and sign-in suites run in Chromium, Firefox and WebKit. Its API and
  example suites run in Chromium only
- `TRACE` operations are left out of generated API clients
- Sign-in does not cover interactive Authorization Code with PKCE, the device code grant, token
  revocation or mutual TLS. See [Authentication](authentication.md#limitations)
- For schema and generation limits, see [API Testing](api-testing.md#notes)
