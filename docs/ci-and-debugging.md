# CI and Debugging

Run your tests on a build server and find out why one failed. [Back to the index](README.md).

**On this page:** [GitHub Actions](#github-actions) · [GitLab CI](#gitlab-ci) ·
[Azure Pipelines](#azure-pipelines) · [Browser Matrix](#browser-matrix) · [Caching](#caching) ·
[Traces and Reports](#traces-and-reports) · [Verbose Output](#verbose-output) ·
[Exit Codes](#exit-codes) · [UI Mode](#ui-mode) · [Workers, Shards and Logins](#workers-shards-and-logins)

## GitHub Actions

In a project with a Playwright config, this writes the workflow for you:

```sh
npx pw-booty-strap add ci
```

It works in any Playwright Test project, and in a monorepo if you name the folder of the tests, as in
`add ci packages/e2e`. For an npm project that only drives pages in Chromium, it writes this as
`.github/workflows/e2e.yml`:

```yaml
name: End-to-end tests

on:
  pull_request:
  push:
    branches: [main, master]

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 24.x
          cache: npm
      - run: npm ci
      # List the same browsers as your Playwright config.
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test
        # What your tests read from the environment, if anything:
        # env:
        #   BASE_URL: https://staging.example.com
        #   EXAMPLE_CLIENT_SECRET: ${{ secrets.EXAMPLE_CLIENT_SECRET }}
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: ${{ !cancelled() }}
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 7
```

| Part            | Where it comes from                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| Package manager | Your lockfile: npm, pnpm, Yarn or Bun. Commit it, because the workflow installs what it lists                      |
| Browsers        | Your Playwright config. Change the workflow when you change them there                                             |
| API clients     | With APIs in your config, `generate-api --offline` runs before the tests                                           |
| HTML report     | Kept if your config writes one, but never with API or sign-in tests: see [Traces and Reports](#traces-and-reports) |

The actions are pinned to full commit hashes, so a moved tag cannot change what runs.

Two things are left to you:
- **The address of your site.** GitHub has to reach it. If your config reads `BASE_URL`, as a generated one
  does, set it under `env`. To test your app on the build server itself, start it with Playwright's
  [`webServer`](https://playwright.dev/docs/test-webserver)
- **Secrets.** Save them in the settings of your repository, then name them under `env`

If a workflow runs Playwright already, `add ci` writes nothing and says which one.

With `CI` set, as it is on GitHub, a generated config rejects `test.only` and retries a failed test
twice.

If you commit the generated API files, you can also check that they are current. Add this after the
`generate-api` step, which updates them:

```yaml
- run: test -z "$(git status --porcelain tests/api tests/generated/api docs/api-schema)"
```

## GitLab CI

Save this as `.gitlab-ci.yml`:

```yaml
e2e:
  image: node:24-bookworm
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
  script:
    - npm ci
    # List the same browsers as your Playwright config.
    - npx playwright install --with-deps chromium
    - npx playwright test
  # Only for projects without API or sign-in tests: see Traces and Reports.
  artifacts:
    when: always
    paths:
      - playwright-report/
    expire_in: 1 week
```

Add the address of your site and any secrets under **Settings > CI/CD > Variables**. Tests read them from
the environment.

## Azure Pipelines

Save this as `azure-pipelines.yml`:

```yaml
trigger:
  - main

pool:
  vmImage: ubuntu-24.04

steps:
  - task: UseNode@1
    inputs:
      version: 24.x
  - script: npm ci
  # List the same browsers as your Playwright config.
  - script: npx playwright install --with-deps chromium
  - script: npx playwright test
    env:
      # Azure does not set this itself.
      CI: 'true'
      # A secret variable of the pipeline has to be named here.
      EXAMPLE_CLIENT_SECRET: $(EXAMPLE_CLIENT_SECRET)
  # Only for projects without API or sign-in tests: see Traces and Reports.
  - task: PublishPipelineArtifact@1
    condition: succeededOrFailed()
    inputs:
      targetPath: playwright-report
      artifact: playwright-report
```

For a repository on Azure Repos, a branch policy with a build validation runs it on pull requests.

## Browser Matrix

With the lists in [Environment and Browsers](getting-started.md#environment-and-browsers), pull
requests can run Chromium only, and a nightly run a larger selection. Change three places in the
workflow: add a schedule under `on`, add the strategy to the test job, and put the two steps below in
place of its own install and test steps.

```yaml
# Under on:
schedule:
  - cron: '17 2 * * *'

# In jobs.test:
strategy:
  matrix:
    include:
      - selection: default
        install: chromium
      - selection: all
        install: chromium firefox webkit
  fail-fast: false

# In the steps of jobs.test, after npm ci:
- run: npx playwright install --with-deps ${{ matrix.install }}
  if: (github.event_name == 'schedule') == (matrix.selection == 'all')
- run: npm test
  if: (github.event_name == 'schedule') == (matrix.selection == 'all')
  env:
    BROWSERS: ${{ matrix.selection }}
```

The install names are the underlying browser engines. The `all` list includes an iPhone profile,
which runs in WebKit.

## Caching

| What                      | Cache it?                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| Package manager downloads | Yes. `cache: npm` above does this.                                                        |
| Playwright browsers       | Usually not: downloading is about as quick. If you do, key it on the Playwright version.  |
| `playwright/.auth/`       | **Never.** It holds live tokens and saved logins. Do not upload it as an artefact either. |
| `test-results/`, reports  | No. They are output, and can hold secrets.                                                |

Each CI run signs in afresh. That is intended.

## Traces and Reports

A trace records every step of a test, which makes it the best way to debug a CI failure. It also
records every API request with its headers, and Playwright cannot redact it. An HTML report holds
request headers too whenever a request got no response, even if the test passed.

| Project                    | Reporter | Trace              |
| -------------------------- | -------- | ------------------ |
| Pages only                 | `html`   | `'on-first-retry'` |
| Made with `--api`/`--auth` | `list`   | `'off'`            |

A generated project of the second kind has the HTML reporter and the trace setting commented out in
`playwright.config.ts`, so you can opt in. `'on-first-retry'` records a trace when a failed test is
first retried, which happens only on CI.

With `add api` or `add auth`, set the second row [yourself](existing-projects.md#manual-changes).

To debug one failure, record a trace on your own machine and open it:

```sh
npx playwright test tests/example.spec.ts --trace on
npx playwright show-trace test-results/<folder>/trace.zip
```

Treat traces, reports, `test-results/` and CI logs from tests that use real secrets as secrets.
Prefer test accounts with little access.

## Verbose Output

`PW_BOOTY_STRAP_LOG=debug` prints what this package does, to stderr. Use it for a test run,
or pass `--verbose` to the command line:

```sh
PW_BOOTY_STRAP_LOG=debug npm test
npm run api:generate -- --verbose
```

On Windows, set the variable as shown in [Troubleshooting](troubleshooting.md#debugging). Debug
lines never contain credentials, headers or full URLs. Playwright's own `DEBUG=pw:api` log can, so
do not share it.

## Exit Codes

Every `pw-booty-strap` command ends with one of these, so a build step can rely on them:

| Code | Meaning                                                                                |
| ---- | -------------------------------------------------------------------------------------- |
| `0`  | It worked. Read the warnings: `generate-ui` only warns about a page it could not open. |
| `1`  | It failed, and the message says why. For `clean-up`, something may still be there.     |
| `2`  | Nothing was done: a wrong option, a file in the way or a missing generator package.    |

`generate` ends with the code of the part that failed. If that is the API part, the UI part did not run.
With `--install`, code `1` means that the files were written but a step after that failed.

## UI Mode

UI mode shows each step, the page at that moment and the locators, and reruns tests as you edit.

```sh
npx playwright test --ui
```

A generated project also has `npm run test:ui`. UI mode traces what it runs, so tokens are visible
in it: take care when sharing your screen.

## Workers, Shards and Logins

**Workers** are parallel processes on one machine. They share `playwright/.auth/`, and a lock makes
sure that one of them fetches a token while the others wait for it. See
[Authentication](authentication.md#sharing-across-workers).

**Shards** split a suite across machines:

```sh
npx playwright test --shard=1/3
```

Each machine has its own cache, so each signs in for itself. Do not pass `playwright/.auth/`
between jobs. If your provider rotates refresh tokens, limits how often you can sign in or allows
one session per account, give each shard its own account, or use client credentials.

Tests that share an account also share its data on the server. If they change it, give them
separate identities, or run them one at a time:

```sh
npx playwright test --workers=1
```
