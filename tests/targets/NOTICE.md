# Third-Party Test Targets

The suite in this folder drives real, third-party pages and documents. They are **fetched for
testing, not redistributed**: nothing from these projects is committed, vendored or copied into
this repository. `harness/fetch.ts` downloads each file into `node_modules/.cache/targets/`
(git-ignored) and verifies its SHA-256 against the lists in `harness/manifest/`. The suite serves the
files from `127.0.0.1` only. No endorsement by, or affiliation with, any of these projects is implied.

## Sites and Documents

These come from GitHub, at a pinned commit.

| Name        | Source                                          | Commit                                     | Licence                                                                                     | Used for                                                                                                                 |
| ----------- | ----------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `aria`      | https://github.com/w3c/aria-practices           | `f14b2490a6728cda85fd7feafbd148b3c3eaf038` | [W3C Software and Document License](https://www.w3.org/Consortium/Legal/copyright-software) | APG example pages (accordion, tabs, dialog, menu button, combobox, slider, tree view, table, carousel, switch, checkbox) |
| `todomvc`   | https://github.com/tastejs/todomvc              | `ff43b02e59dfa604386bb382034b2cd07c2bcd8a` | MIT                                                                                         | Committed `dist` builds of the React and jQuery examples                                                                 |
| `realworld` | https://github.com/gothinkster/realworld        | `4248dbe042138a357578c15a655a38c12abba353` | MIT                                                                                         | `specs/api/openapi.yml` only                                                                                             |
| `petstore`  | https://github.com/swagger-api/swagger-petstore | `5cb909fc7780bc708151bce0014939acba8b212a` | Apache-2.0                                                                                  | `src/main/resources/openapi.yaml` only                                                                                   |
| `adminlte`  | https://github.com/ColorlibHQ/AdminLTE          | `3bd60e3e60d574f7fa1f9eac419931921230d0b0` | MIT                                                                                         | Built sign-in, mailbox and data table pages, with their style sheet and script                                           |
| `selenium`  | https://github.com/SeleniumHQ/selenium          | `e94ca22b45c51f641c1cf2f687aa95a3952f89bc` | Apache-2.0                                                                                  | Plain HTML test pages: forms, iframes, a shadow root and tables                                                          |

## Libraries

These come from npm, at an exact version. The pages in `harness/pages/` that use them are ours.

| Name                       | Package                         | Version     | Licence    | Used for                                                      |
| -------------------------- | ------------------------------- | ----------- | ---------- | ------------------------------------------------------------- |
| `react`                    | `react`                         | 18.3.1      | MIT        | The MUI and Ant Design pages                                  |
| `react-dom`                | `react-dom`                     | 18.3.1      | MIT        | The MUI and Ant Design pages                                  |
| `mui`                      | `@mui/material`                 | 5.18.0      | MIT        | The MUI page                                                  |
| `antd`                     | `antd`                          | 6.7.4       | MIT        | The Ant Design page                                           |
| `dayjs`                    | `dayjs`                         | 1.11.23     | MIT        | Dates on the Ant Design page                                  |
| `vue`                      | `vue`                           | 3.5.48      | MIT        | The Vuetify page                                              |
| `vuetify`                  | `vuetify`                       | 3.13.8      | MIT        | The Vuetify page                                              |
| `fluent`                   | `@fluentui/web-components`      | 2.6.1       | MIT        | The Fluent UI page                                            |
| `jquery`                   | `jquery`                        | 3.8.0       | MIT        | The jQuery UI page                                            |
| `jquery-ui`                | `jquery-ui`                     | 1.14.2      | MIT        | The jQuery UI page                                            |
| `govuk`                    | `govuk-frontend`                | 5.14.0      | MIT        | The GOV.UK page, which shows the package's own example markup |
| `bootstrap`                | `bootstrap`                     | 5.3.9       | MIT        | Loaded by the AdminLTE pages                                  |
| `popper`                   | `@popperjs/core`                | 2.11.8      | MIT        | Loaded by the AdminLTE pages                                  |
| `overlayscrollbars`        | `overlayscrollbars`             | 2.17.1      | MIT        | Loaded by the AdminLTE pages                                  |
| `tabulator`                | `tabulator-tables`              | 6.7.1       | MIT        | The AdminLTE data table                                       |
| `angular-core`             | `@angular/core`                 | 22.3.4      | MIT        | The Angular Material page                                     |
| `angular-common`           | `@angular/common`               | 22.3.4      | MIT        | The Angular Material page                                     |
| `angular-compiler`         | `@angular/compiler`             | 22.3.4      | MIT        | The Angular Material page, which is compiled in the browser   |
| `angular-forms`            | `@angular/forms`                | 22.3.4      | MIT        | The Angular Material page                                     |
| `angular-platform-browser` | `@angular/platform-browser`     | 22.3.4      | MIT        | The Angular Material page                                     |
| `angular-cdk`              | `@angular/cdk`                  | 22.3.5      | MIT        | The Angular Material page                                     |
| `angular-material`         | `@angular/material`             | 22.3.5      | MIT        | The Angular Material page                                     |
| `rxjs`                     | `rxjs`                          | 7.8.2       | Apache-2.0 | The Angular Material page                                     |
| `webawesome`               | `@awesome.me/webawesome`        | 3.16.0      | MIT        | The Web Awesome page                                          |
| `kendo`                    | `kendo-ui-core`                 | 2026.4.1214 | Apache-2.0 | The Kendo UI page: the open-source core only                  |
| `kendo-theme`              | `@progress/kendo-theme-default` | 14.12.0     | Apache-2.0 | The style sheet of the Kendo UI page                          |
| `primevue`                 | `primevue`                      | 4.5.5       | MIT        | The PrimeVue page                                             |
| `primevue-themes`          | `@primevue/themes`              | 4.5.4       | MIT        | The styles of the PrimeVue page                               |
| `ag-grid`                  | `ag-grid-community`             | 37.0.0      | MIT        | The AG Grid page                                              |
| `datatables`               | `datatables.net`                | 3.1.8       | MIT        | The page of jQuery-era plugins                                |
| `datatables-dt`            | `datatables.net-dt`             | 3.1.8       | MIT        | The style sheet of DataTables                                 |
| `select2`                  | `select2`                       | 4.2.0       | MIT        | The page of jQuery-era plugins                                |
| `flatpickr`                | `flatpickr`                     | 4.6.13      | MIT        | The page of jQuery-era plugins                                |

MUI 5 is the last version with a file that runs without a build step. Radix and shadcn/ui publish no
such file, so they are not here. `tests/pom/hiding-popups.spec.ts` covers how their popups behave, on
a small page written for that test. It contains no code or markup from either project.

Only open-source versions are used:
- **PrimeVue** stays at version 4, because version 5 has a commercial licence.
- **Kendo UI** is the open-source core, not the full product. Its ready-built file stops loading part of
  the way through, so the page only uses the widgets that load.
- **DevExtreme and Syncfusion** need a paid or registered licence, so they are not here.

## Licences and Downloads

Each licence file is part of the manifest and is fetched and hash-checked with the rest. If a package
has no licence file, its `package.json`, which names the licence, is used instead. GitHub files are
downloaded from `raw.githubusercontent.com`, and npm files from `cdn.jsdelivr.net`.

The pages never reach the internet when tested: every browser context refuses non-loopback requests
and websockets. If a page loads a pinned npm file from the CDN, the suite answers with the cached copy.

The `aria` licence file links to the
[2023 W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/),
which allows copying and modification, requires its notice on redistributed copies, and forbids
using the W3C name in advertising without permission. CI keeps the downloaded files, with their
licence files, in the GitHub Actions cache only. If you ever commit or publish any of these files,
include the licence and notices that each project requires.

## Running

```sh
bun run test:targets                 # both steps: fetch, then test
node tests/targets/harness/fetch.ts          # download and verify (Node 22.18+); skips the network if cached
node tests/targets/harness/fetch.ts --check  # verify the cache offline
playwright test -c tests/targets/playwright.config.ts
```

## Updating a Pin

The pins are in `harness/manifest/`: `libraries.ts` for component libraries (`angular.ts` and
`web-awesome.ts` for the two that are split into many files), `sites.ts` for AdminLTE, Selenium and
what they load, and `manifest.ts` for the rest.
1. Set `revision` to the new commit SHA (the full 40 characters). For an npm package, it is the exact version:
   the second argument of `npmTarget`.
2. For every file of that target, download it at the new revision and compute its hash:
   - GitHub: `curl -sSL https://raw.githubusercontent.com/<source>/<revision>/<path> | shasum -a 256`
   - npm: `curl -sSL https://cdn.jsdelivr.net/npm/<source>@<revision>/<path> | shasum -a 256`

   Review the diff of the files first: they are untrusted input and must never be executed outside
   the browser.

3. Put each new hash beside its file in the manifest. Add or remove files there if the pages now need others
   (a script missing from the manifest gets a 404 from the local server, or is refused if the page
   loads it from the CDN). The AdminLTE pages name the exact versions that they load, so update those
   packages together with it.
4. Check the licence file is still the same licence; set `licence` if it changed. `npmTarget` assumes MIT.
   Update the tables above too.
5. Run `node tests/targets/harness/fetch.ts`, then the suite. A hash mismatch stops the fetch and writes
   nothing.
