# CI and Debugging

Run your tests on a build server and find out why one failed. [Back to the index](README.md).

**On this page:** [GitHub Actions](#github-actions) · [Caching](#caching) ·
[Traces and Reports](#traces-and-reports) · [Verbose Output](#verbose-output) ·
[Exit Codes](#exit-codes) · [UI Mode](#ui-mode) · [Workers, Shards and Logins](#workers-shards-and-logins)

## GitHub Actions

Save this as `.github/workflows/e2e.yml`. It assumes npm, a committed `package-lock.json` and a
Chromium-only project. The actions are pinned to full commit hashes, so a moved tag cannot change
what runs.

```yaml
name: End-to-end tests

on:
    pull_request:
    push:
        branches: [main]

permissions:
    contents: read

jobs:
    test:
        runs-on: ubuntu-24.04
        timeout-minutes: 15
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
            - run: npm test
              env:
                  # Only if your identities read it with env('EXAMPLE_CLIENT_SECRET').
                  EXAMPLE_CLIENT_SECRET: ${{ secrets.EXAMPLE_CLIENT_SECRET }}
            # Only for projects without API or sign-in tests: see Traces and Reports.
            - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
              if: ${{ !cancelled() }}
              with:
                  name: playwright-report
                  path: playwright-report/
                  retention-days: 7
```

With `CI` set, as it is on GitHub, a generated config rejects `test.only` and retries a failed test
twice.

If you use API testing and commit the generated files, check that they are current before the
tests. `--offline` uses the saved schema snapshot and makes no request:

```yaml
- run: npm run api:generate -- --offline
- run: test -z "$(git status --porcelain tests/api tests/generated/api docs/api-schema)"
```

If you do not commit them, run the first line alone.

## Browser Matrix

With the lists in [Environment and Browsers](getting-started.md#environment-and-browsers), use a
Chromium-only job on pull requests and a larger selection in the nightly job. Add a schedule
under `on`, and use the following matrix and steps in the test job.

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

# After npm ci:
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
