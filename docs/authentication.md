# Authentication

Acquire, cache, refresh and share tokens, so a test can say who it runs as.
[Back to the index](README.md).

`pw-booty-strap/auth` works for API tests and page tests alike. Token requests use plain
`fetch`, not Playwright, so client secrets and passwords stay out of traces.

**On this page:** [Quick Start](#quick-start) · [Choosing an Identity](#choosing-an-identity) · [Providers](#providers) ·
[Login Services](#login-services) · [Environment Files](#environment-files) ·
[Expiry and Refresh](#expiry-and-refresh) · [Sharing Across Workers](#sharing-across-workers) ·
[API Integration](#api-integration) · [Security Notes](#security-notes) ·
[Limitations](#limitations)

## Quick Start

`--auth` adds `tests/auth/identities.ts` and an example spec. The `playwright/.auth/` ignore rule
is already in every generated `.gitignore`. In an existing project, run
`npx pw-booty-strap add auth` instead; it tells you what to install and which lines to
change. See [Existing Projects](existing-projects.md).

```sh
npx pw-booty-strap my-tests --auth --install
cd my-tests
npm test
```

`tests/auth/identities.ts` declares the identities with `defineIdentities`. Each identity says how
to get its token. Secrets are read with `env()`, which reads the variable only when the token is
first needed, so a missing variable fails only the tests that use that identity:

```ts
// tests/auth/identities.ts
import { defineIdentities, env, oauth2, staticToken } from 'pw-booty-strap/auth';

// Who your tests can run as. Each identity says how to get a token; tokens are cached under
// playwright/.auth/ (git-ignored) and shared between workers. Treat that folder as secret.
export const IDENTITIES = defineIdentities(
  {
    // A fixed token, so the example spec runs offline. Replace it with a real one.
    demo: { token: staticToken('demo-token') },

    // A machine-to-machine OAuth2 client. Secrets are read from the environment only when the
    // identity is first used, so a missing variable fails only the tests that need it.
    service: {
      token: oauth2.clientCredentials({
        tokenUrl: 'TODO: https://auth.example.com/oauth/token',
        clientId: 'TODO: your-client-id',
        clientSecret: env('EXAMPLE_CLIENT_SECRET'),
      }),
    },
  },
  // Who API calls run as unless a test chooses. `defaultUiIdentity` does the same for the browser.
  { defaultApiIdentity: 'demo' },
);
```

The example spec runs against a local server that accepts `Bearer demo-token`, so it passes offline.
A test picks an identity with `test.use({ identity: { api: 'service' } })` and reads its credentials through
the `auth` fixture. `auth.as(name)` reads another identity in the same test. Both files on this
page are the ones that `--auth` creates. This is the second:

```ts
// tests/auth/example-auth.spec.ts
import { createServer, type Server } from 'node:http';
import { test as base, expect } from '@playwright/test';
import { withIdentities } from 'pw-booty-strap/auth';
import { IDENTITIES } from './identities.js';

// `test` is Playwright's test plus an `auth` fixture for the API identity. Pick another with
// `test.use({ identity: { api: 'service' } })`. With --api, the generated ../api/index.ts does
// the same.
const test = withIdentities(base, IDENTITIES);

// A local server stands in for your API, so this test passes offline without real credentials.
// Delete this file when you replace the `demo` identity.
let server: Server;
let baseUrl = '';

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const allowed = request.headers.authorization === 'Bearer demo-token';
    response.writeHead(allowed ? 200 : 401, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: allowed }));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('No TCP port.');
  }
  baseUrl = `http://127.0.0.1:${String(address.port)}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

test('requests carry the identity token', async ({ request, auth }) => {
  const response = await request.get(`${baseUrl}/me`, {
    headers: { authorization: await auth.header() },
  });

  expect(response.ok()).toBe(true);
});

test('another identity is read with auth.as', async ({ auth }) => {
  expect(await auth.as('demo').header()).toBe('Bearer demo-token');
});
```

`auth` has `token()`, `header()` and `invalidate()`, each taking an optional credential name. An
identity with several credentials declares them under `credentials`, and the token it gives by
default is `credentials.default`.

`defineIdentities` takes these options:

| Option               | What it sets                                        | Default                           |
| -------------------- | --------------------------------------------------- | --------------------------------- |
| `directory`          | Where saved logins and tokens are kept              | `playwright/.auth/pw-booty-strap` |
| `refreshBefore`      | How long before expiry a token is renewed           | `60000` ms                        |
| `renewTimeout`       | How long one acquire or refresh call may take       | `30000` ms                        |
| `defaultApiIdentity` | Who API calls run as, unless a test says            | Nobody                            |
| `defaultUiIdentity`  | Who is signed in to the browser, unless a test says | Nobody                            |
| `fetch`              | The `fetch` that token requests are sent with       | `globalThis.fetch`                |

Identity names may use letters, digits, `_` and `-`. Every duration you write is in milliseconds.

The default folder sits inside Playwright's `playwright/.auth`, so your own files there are left
alone. If you set `directory`, use a new or empty folder. A folder with other files in it, the
working directory and its parents are refused.

## Choosing an Identity

A test can have two users: one who calls the API, and one who is signed in to the browser. An
administrator can then create a record that a user with fewer permissions looks at.

| Side           | Who it is                                                                    | Default              |
| -------------- | ---------------------------------------------------------------------------- | -------------------- |
| `identity.api` | Who the `api` and `auth` fixtures and a page's `api` act as                  | `defaultApiIdentity` |
| `identity.ui`  | Who is signed in to the browser, through the identity's saved `storageState` | `defaultUiIdentity`  |

To test who may do what, set `permissions` in `test-data.ts`: `generate-api` writes the tests. See
[Generated API Tests](generated-tests.md).

Set the usual users once, where you declare them:

```ts
// tests/auth/identities.ts
import { defineIdentities, env, staticToken, uiLogin } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities(
    {
        admin: { token: staticToken(env('ADMIN_TOKEN')) },
        shopper: {
            storageState: uiLogin(
                { email: env('SHOPPER_EMAIL'), password: env('SHOPPER_PASSWORD') },
                async ({ page, email, password }) => {
                    await page.goto('/login');
                    await page.getByLabel('Email').fill(email);
                    await page.getByLabel('Password').fill(password);
                    await page.getByRole('button', { name: 'Sign in' }).click();
                    await page.waitForURL('**/account');
                },
            ),
        },
        guest: {}, // nobody: no token and no login
    },
    { defaultApiIdentity: 'admin', defaultUiIdentity: 'shopper' },
);
```

Most tests then need no setup:

```ts
test('a new product is shown', async ({ web }) => {
    const shop = web.create(CataloguePage);
    await shop.api.post({ name: 'Jam jar', price: 4 }); // as the administrator
    await shop.goto(); // as the shopper
});
```

For a file about someone else, say so once at the top. The side that you leave out keeps its
default:

```ts
test.use({ identity: { ui: 'guest' } }); // signed out; the API is still the administrator
```

- **A side with no default is nobody.** It never uses the other side's identity. For one user on
  both sides, name them twice: `{ api: 'admin', ui: 'admin' }`
- **`test.use` replaces the whole choice.** Inside a `test.describe`, set both sides again if the
  file changed both
- **Cookies stay apart.** When the two sides differ, API calls have cookies of their own. When they
  are the same, a page's `api` shares the browser's cookies
- **API calls prefer a token.** When the two sides differ, an API identity with a token for every
  API sends only its tokens. Otherwise, the cookies of its saved login, if it has one, are sent too
- **API-only files can skip the browser login.** Playwright prepares the browser's login for every
  test, so a `defaultUiIdentity` signs in, once, even if no page is opened. Use
  `identity: { ui: 'guest' }` there to avoid it. A browser starts only when a login has to be made,
  so API tests whose identities have no `uiLogin` need no browser

### Several APIs or Sites

A test has one user for all its APIs, and one for all its sites. Most other cases need only a line or two:

| You want                              | Do this                                                                                |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| One user, with a token for each API   | Name [a credential after each API](#one-user-several-apis)                             |
| Another user for one API call         | Use `apiAs`, as in `apiAs('courier').delivery.getParcel()`                             |
| Another user for one site             | Choose that user in the tests of the site: `test.use({ identity: { ui: 'courier' } })` |
| One user, signed in to several sites  | Sign in to each site in the same `uiLogin`, as below                                   |
| Two users in the browser, in one test | Open a second, signed-out window, as below                                             |

**One user, signed in to several sites.** The saved login keeps every site that you sign in to:

```ts
// tests/auth/identities.ts
import { defineIdentities, uiLogin } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities({
    manager: {
        storageState: uiLogin(async ({ page }) => {
            for (const site of ['https://shop.example', 'https://delivery.example']) {
                await page.goto(`${site}/login`);
                await page.getByRole('button', { name: 'Sign in' }).click();
                await page.getByRole('heading', { name: 'Welcome' }).waitFor(); // signed in
            }
        }),
    },
});
```

**Two users in one test.** A new window starts with the login of `identity.ui`, so ask for an empty one. Then
sign in there as the second user:

```ts
test('a manager and a courier', async ({ page, browser }) => {
    await page.goto('/parcels'); // the manager

    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const courierPage = await context.newPage();
    await courierPage.goto('https://delivery.example/login'); // nobody yet: sign in here
    await context.close();
});
```

## Providers

| Provider                                            | Use it for                                                                                                                                                      |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `staticToken(secret)`                               | A personal access token, API key or pre-issued JWT. Expiry is read from a JWT `exp` claim when there is one. Not persisted.                                     |
| `basicCredentials({ username, password })`          | HTTP basic authentication. Not persisted.                                                                                                                       |
| `oauth2.clientCredentials(options)`                 | Machine-to-machine access. Persisted.                                                                                                                           |
| `oauth2.password(options)`                          | The resource owner password grant (`username`, `password`), for test tenants that still allow it. Persisted.                                                    |
| `oauth2.refreshToken(options)`                      | Starting from a long-lived `refreshToken`. Persisted.                                                                                                           |
| `oauth2.jwtBearer(options)`                         | The RFC 7523 JWT bearer grant, with an `assertion` string or a `jwt()` provider. Persisted.                                                                     |
| `jwt(options)`                                      | Signing a JWT locally with `node:crypto`. `algorithm` is `HS256`, `RS256`, `ES256`, `PS256` or `EdDSA`. Takes `key`, `claims` and `maxAge` (ms). Not persisted. |
| `loginRequest(options)`                             | A custom login endpoint. `extract` reads a JSON path, header or cookie, or calls a response handler. Persisted.                                                 |
| `customToken(acquire, options?)`                    | Pass `acquire` and an optional `refresh` for a custom token provider. To persist its tokens, set `persist: true` and give it a non-empty `fingerprint`.         |
| `uiLogin(inputs, login, options?)` (`storageState`) | Logs in through the browser once and saves the browser state for reuse (see below). Set it as an identity's `storageState`, not its `token`.                    |
| `totp(secret, options?)`                            | [Codes from an authenticator app](#codes-from-an-authenticator-app), as an input of `uiLogin` or in the `body` of `loginRequest`.                               |

The OAuth 2 providers take an endpoint, either `tokenUrl` or `issuer`. With `issuer`, the
`token_endpoint` comes from OIDC discovery (`/.well-known/openid-configuration`), read once.
Client authentication is `clientAuth: 'basic'` (the default), `'body'` or `'private_key_jwt'`, and
the last one needs a `privateKey` and `privateKeyAlgorithm`. Other fields are `clientSecret`,
`scope`, `audience` and `extraParams`.

`customToken` also covers a token that sits in a saved storage state file, such as one that another
tool wrote:

```ts
// tests/auth/identities.ts
import { readFile } from 'node:fs/promises';
import { customToken, defineIdentities } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities({
    partner: {
        token: customToken(async () => {
            const state: { cookies: { name: string; value: string }[] } = JSON.parse(
                await readFile('partner-state.json', 'utf8'),
            );
            const cookie = state.cookies.find(({ name }) => name === 'access_token');
            if (cookie === undefined) {
                throw new Error('partner-state.json has no access_token cookie.');
            }
            return { accessToken: cookie.value, tokenType: 'Bearer' };
        }),
    },
});
```

`env()` reads a value only when it is first needed. Besides secrets, it works for `tokenUrl`,
`issuer`, `clientId` and the `url` of `loginRequest`, so one identities file serves several
environments. Each worker reads a provider's secrets once to name its cache file, and again when the
provider requests a token. It reads the inputs of a `uiLogin` once.

`maxAge` is in milliseconds for `loginRequest`, for `jwt` and for `signJwt`, which signs a single
JWT without an identity:
- In `loginRequest` it is the lifetime of a token that states none. The default is one hour
- In `jwt` and `signJwt` it is required, and sets the `exp` claim

### Logging in Through the UI

For a page test, log in through the browser once and reuse the saved state:

```ts
// tests/auth/identities.ts
import { defineIdentities, env, uiLogin } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities({
    admin: {
        storageState: uiLogin(
            { email: env('E2E_USER'), password: env('E2E_PASSWORD') },
            async ({ page, email, password }) => {
                await page.goto('/login');
                await page.getByLabel('Email').fill(email);
                await page.getByLabel('Password').fill(password);
                await page.getByRole('button', { name: 'Sign in' }).click();
                await page.waitForURL('**/dashboard');
            },
        ),
    },
});
```

The first argument holds the inputs: what the login needs. Each one is a text or a function that
reads it, such as `env()`, and arrives in the login as a value. The function also receives `page`,
`baseURL` and `identity`, so an input cannot have one of those names. The relative address `/login`
needs `use.baseURL` in `playwright.config.ts`. A login that needs no inputs is just `uiLogin(login)`.

**Give the user and password as inputs.** A saved login belongs to the source text of the login
function, its inputs, its `maxAge`, the `baseURL` and the project's `httpCredentials`,
`extraHTTPHeaders`, `clientCertificates` and `locale`. So another user never reuses it. A value that
the function reads by itself, such as an environment variable or a constant, is not part of that. Pass
it as an input, or a run for a new user could continue as the previous one. Only a salted hash of the inputs is stored.
- **Settings.** The login runs in a fresh, signed-out browser context with the project's settings,
  such as `baseURL`, `locale`, `proxy`, `httpCredentials`, `ignoreHTTPSErrors` and `viewport`, but
  never its `storageState`. Projects for several browsers and devices share one login; if one of
  those settings chooses the user or site, make it an input too
- **Browser.** It starts only when a login has to be made
- **Time limit.** A login may take as long as one test, and that time is not taken from the test.
  The login stops just before that limit, to give you a clear error. End your function by waiting for
  something that appears only once signed in
- **Errors.** A failed login names the identity and keeps the step that failed: the call of Playwright,
  the locator it waited for and the line of your function. The login's inputs and URL query strings are
  removed. The message of an error that is not from Playwright, such as one that you throw, is left
  out, because it could hold anything. A secret that the function gets elsewhere and puts in a
  locator is not recognised, so make it an input
- **Failed attempts.** A login that fails three times in one run is not tried again, so that the site
  does not lock the account. A corrected input, such as a new password, starts again at once.
  Otherwise the failures count for five minutes
- **Nothing is recorded.** No report step, trace, screenshot, video or HAR file holds what the login
  does, so typed passwords do not reach them. This is also true when the API side starts the login,
  such as `apiAs`. The saved state still holds the session, so keep it private

Then add the identities to the `test` that your specs import. This works with the `test` from
`pw-booty-strap/pom` or from `@playwright/test`:

```ts
// tests/example.spec.ts
import { expect, test as base } from 'pw-booty-strap/pom';
import { withIdentities } from 'pw-booty-strap/auth';
import { IDENTITIES } from './auth/identities.js';

const test = withIdentities(base, IDENTITIES);
test.use({ identity: { ui: 'admin' } });

test('opens the dashboard already logged in', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
});
```

The saved login is reused for one hour, or until its session cookie expires. By default every
`HttpOnly` cookie counts as one, and other cookies do not. Name the cookie that keeps the user signed
in with the `sessionCookie` option, and only that one counts. Set `maxAge` (in milliseconds) to
change the hour. These options go after the login function, as in
`uiLogin(inputs, login, { sessionCookie: 'session', maxAge: 600_000 })`. To log in again sooner,
delete `playwright/.auth/pw-booty-strap/`, which also clears saved tokens.

A test whose `identity.ui` has a `storageState` gets that state as its `storageState`. Otherwise it
keeps the project's `storageState`.

### Codes from an Authenticator App

Give the test account an authenticator app as its second step, and copy the key that the site shows
beside the QR code. `totp` makes the codes from it:

```ts
// tests/auth/identities.ts
import { defineIdentities, env, totp, uiLogin } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities({
    admin: {
        storageState: uiLogin(
            { password: env('ADMIN_PASSWORD'), code: totp(env('ADMIN_2FA_SECRET')) },
            async ({ page, password, code }) => {
                await page.goto('/login');
                await page.getByLabel('Password').fill(password);
                await page.getByRole('button', { name: 'Sign in' }).click();
                await page.getByLabel('Code').fill(await code());
                await page.waitForURL('**/dashboard');
            },
        ),
    },
});
```

In the login, `code` is a function, so that the code is made when it is typed. Sites that need other settings take
`totp(secret, { digits: 8, period: 60, algorithm: 'SHA256' })`. The key is as secret as the password.

Most sites accept each code once. If two logins of one account can run in the same half minute, use an
account for each.

**Codes by email or text** have no function here, because every mailbox is different. Ask for a fixed
code for test accounts, or read the message in the login with your mail service's API, such as that of
Mailpit on a test server. Use `expect.poll` to wait for the message.

### Logins in Session Storage

Some sites keep the login in `sessionStorage`, which Playwright does not save. Tests then start signed
out although the login worked. Say so in the options, as in
`uiLogin(inputs, login, { sessionStorage: true })`.

The values are put back in every tab that a test opens in its own `context`, including `page`. A test
that signs out stays signed out in that tab. They travel in the site's `localStorage`, as the entry
`pw-booty-strap:session`, which your site ignores. A context that you make with `browser.newContext()`
does not get them.

### Passkeys

With Playwright 1.65 or later, a login can create a passkey or use one:

```ts
// tests/auth/identities.ts
import { defineIdentities, env, uiLogin } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities({
    shopper: {
        storageState: uiLogin(
            { password: env('SHOPPER_PASSWORD') },
            async ({ page, password }) => {
                await page.goto('/login');
                await page.getByLabel('Password').fill(password);
                await page.getByRole('button', { name: 'Sign in' }).click();
                await page.getByRole('button', { name: 'Create a passkey' }).click();
                await page.getByText('Passkey saved').waitFor();
            },
            { passkeys: true },
        ),
    },
});
```

The passkey is saved with the login, so tests can sign in with it. To use one that your site already
knows, add it at the start of the login with Playwright's
[`page.context().credentials.create()`](https://playwright.dev/docs/api/class-credentials#credentials-create).
- Every login that creates a passkey adds one to the account. Delete old ones now and then, or use one
  that exists
- A passkey counts how often it was used, and each test starts from the saved number. A site that
  refuses a number it has seen lets only the first test in. Sign in with the passkey in the login
  instead, so that tests only reuse the session

## Login Services

Use an account made for tests, in a test tenant if you can.

| Service            | Pages                                                                                              | API                                                                                                | What can stop a test                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Microsoft Entra ID | `uiLogin` with `sessionStorage: true`, where Microsoft's MSAL library keeps its tokens by default  | `oauth2.clientCredentials`, with the scope `<api>/.default`                                        | A second step. Give the account an authenticator app and use `totp`, or leave it out of the policy that asks |
| Okta               | `uiLogin`. Okta's library uses `localStorage` by default                                           | `oauth2.clientCredentials`                                                                         | A second step, as above                                                                                      |
| Auth0              | `uiLogin`. Its library keeps tokens in memory by default, and gets new ones with the saved cookies | `oauth2.clientCredentials`, with `audience`                                                        | A CAPTCHA. In Bot Detection, set it to never appear in the test tenant, or allow the address of your CI      |
| Google             | Not Google's own page: it refuses automated browsers. Give your site another way in for tests      | `oauth2.refreshToken`, with a token that you got by hand                                           | Google's page, as said. Do not try to disguise the browser                                                   |
| Keycloak           | `uiLogin`                                                                                          | `oauth2.clientCredentials`, or `oauth2.password` with "Direct access grants" on in the test client | A required action, such as a new password at the first sign-in                                               |
| Amazon Cognito     | `uiLogin`                                                                                          | `oauth2.clientCredentials`                                                                         | Its token address has no password grant, so `oauth2.password` does not work                                  |

This table is a starting point: it has not been tested against the services, and their settings change. If tests start signed out,
look in the browser's developer tools for where your site keeps its login: cookies, `localStorage` and
IndexedDB are always saved, and `sessionStorage` when you ask.

## Environment Files

New projects load their environment through `defineEnv` in `env.ts`. In an existing project, import
the environment module from your Playwright config to opt in. You can set
`{ file: new URL('.env.test', import.meta.url) }` to keep test settings separate from an
application's environment. Values already set in CI or the shell take precedence.

Put variable names in `.env.example` and store their values in your private environment.
Keep using `env('EXAMPLE_CLIENT_SECRET')` in identity definitions so the secret is needed only when
the identity is used. See [Environment and Browsers](getting-started.md#environment-and-browsers).

## Expiry and Refresh

A token's expiry comes from the first of these that exists:
1. `expires_in` in the token response;
2. the JWT `exp` claim, which is decoded but not verified;
3. the provider's `maxAge` option, in milliseconds;
4. otherwise a `loginRequest` token lasts one hour, and other tokens do not expire.

A token is stale once `expiresAt - refreshBefore` has passed. The margin is capped at half the
token's lifetime at issue, so a `refreshBefore` longer than the lifetime does not renew a fresh
token on every call. Refreshing uses the `refresh_token` grant when the token has a refresh token
and the provider supports it. When that fails, the provider requests a new token.

An error about a token names the identity:
`The token of the identity "admin" is not available: ...`. For a named credential it starts
`The credential "delivery" of the identity "admin"`. The provider's own error is its `cause`.

A `TokenEndpointError` holds only the HTTP status and the OAuth `error` code, and the code only if
it is a recognised one such as `invalid_client`. It drops `error_description`, because a server
can repeat your secrets there; look in the identity provider's logs for the detail. A token or
login request that gets no response reports only the host and, when known, the network error code.
If you supply your own `fetch`, errors that it throws itself are passed through, so keep secrets
out of those.

`await auth.invalidate()` forgets the token. Later calls never reuse, or wait to share, a request
that was already running. That request is not cancelled: its callers still receive its token, but
it is not cached. Other workers are not told: one that holds the old token, or is getting one at that
moment, keeps it until it is refused or stale.

A `401` from the API's own origin, on a request that sent credentials, makes the client renew the
credentials once and retry the request once. The retry passes the refused token back to the
identity, which renews it only if it is still the cached one (compare-and-refresh). So when
several requests, workers or processes are refused the same token at once, it is renewed once, and
the others reuse the new token. The retry is skipped if the renewed credentials are the same as
before. To turn it off, pass `retryOnUnauthorized: false` to `createApiTest`, which covers `api`,
`apiAs` and the typed `api` of pages. The generated registry does not set it, so make that change
in a file you own that calls `createApiTest`. A `.raw` call never renews credentials, so a test
can assert the `401` itself; see [API Testing](api-testing.md).

## Sharing Across Workers

Tokens and login states are cached in `playwright/.auth/pw-booty-strap/`, which every worker
and every run shares:

```text
playwright/.auth/pw-booty-strap/
├── .gitignore                                  # `*`, created once
├── .salt                                       # random key for the file names
├── tokens/<identity>.<credential>.<hash>.json  # one file per identity and credential
└── state/<identity>.<hash>.json                # UI login state
```

- The folders are created with mode `0o700` and each file with `0o600`. Writes go to a temporary
  file that is then renamed, so a reader never sees a partial file
- Those modes let only your user read the files on Linux and macOS. Windows ignores them, and uses the
  permissions of your project's folder. So keep the project where other users cannot read it
- The `.gitignore` inside the folder ignores everything in it, so the folder stays out of Git even
  without the root `.gitignore` entry (the scaffold adds that too). Other files in
  `playwright/.auth/` are not covered by it. A folder with another `.gitignore` is refused
- A token file name includes a 16-character HMAC-SHA256 of the provider's kind and settings. That
  covers secrets, also those read from the environment. The key is the salt in `.salt`, a file that is
  created once with mode `0o600`
- Rotating a secret therefore starts a new cache file, and the old one is ignored. Corrupt files and files of an unknown version are replaced
- To clear the cache, delete `playwright/.auth/pw-booty-strap/`. There is no CLI command for
  it

### Locks and Killed Runs

A refresh or a login takes a lock file beside the cache file, so that it happens once. Others wait,
and after a second warn with the lock's path and holder. The holder keeps the lock's timestamp
current and removes only its own lock.

If a run is killed, its lock is recovered without help:
- On the same machine, a lock whose process has ended is taken over at once
- From another machine or container, a lock is taken over once nothing has touched it for 30 seconds
  (tokens) or 2 minutes (UI logins). So recovery takes 2 minutes at most
- The same goes for a file system without hard links, such as FAT and exFAT. The lock may be left
  empty there

## API Integration

The generated `tests/api/index.ts` passes the identities to the registry when
`tests/auth/identities.ts` existed at generation time:

```ts
// tests/api/index.ts (generated)
export const { test, expect } = createApiTest(REGISTRY, { identities: IDENTITIES });
```

To keep the identities in another file, set `apiOptions.identities` in `playwright.config.ts` (like `output`,
it must be relative and must not contain `..`). The
registry links identities only if the file exists when `generate-api` runs, so run it again after
you add the file.

An identity can also download the schema itself, when that needs a sign-in: see
[Schemas Behind a Sign-In](api-testing.md#schemas-behind-a-sign-in).

Each API's `auth.ts` is written once, and its bearer, OAuth 2 and OpenID Connect schemes default
to the identity's token for that API. The environment variable is for calls that run as nobody:

```ts
// tests/api/example/auth.ts (generated once; yours to edit)
import { tokenFor, type TApiAuth } from 'pw-booty-strap/api';

export const AUTH: TApiAuth<'BearerAuth'> = {
    BearerAuth: async ({ identity }) =>
        (await tokenFor(identity, 'example')) ?? process.env['EXAMPLE_BEARER_AUTH'] ?? '',
};
```

`tokenFor` returns the credential named after the API, or else the identity's main `token`. It
returns an empty string when the identity has neither, and `undefined` only when the call runs as
nobody. So a named identity never gets the token from the environment. Without a token for the API,
it uses its saved browser login (the cookies); with neither, the call fails.

### One User, Several APIs

Give a user one token per API by naming each credential after the API:

```ts
// tests/auth/identities.ts
import { defineIdentities, env, staticToken } from 'pw-booty-strap/auth';

export const IDENTITIES = defineIdentities(
    {
        admin: {
            credentials: {
                shop: staticToken(env('SHOP_TOKEN')),
                delivery: staticToken(env('DELIVERY_TOKEN')),
            },
        },
    },
    { defaultApiIdentity: 'admin' },
);
```

`api.shop` then sends the first and `api.delivery` the second, with nothing to set in a test. To
read one yourself, name it: `auth.token('delivery')`.

**A main `token` goes to every API** that the identity has no named credential for. That suits APIs
that share a sign-in. For APIs with different owners, use `credentials` for each one and no `token`,
so that no service receives a token meant for another.

### In Your Tests

One test object serves page objects, APIs and identities. The generated `test` has `web` and `http`
from `pw-booty-strap/pom` as well as `api`, `apiAs` and `auth`. `http` is the untyped client
for `apiUrl`; the `api` fixture holds the typed clients generated from your schemas:

```ts
test('one test object', async ({ web, http, api, auth }) => {
    await web.open(HomePage);
    await http.get('/status');
    await api.example.getStatus();
    await auth.header();
});
```

A typed page's `api` calls as the same identity as the `api` fixture: see
[Choosing an Identity](#choosing-an-identity).

API key and HTTP basic schemes read only the environment variable by default. A test selects an identity
with `test.use({ identity: { api: 'service' } })`, and `apiAs(name)` calls another identity's API client
in the same test: `apiAs('demo').example.getStatus()`. Each other identity's clients use their
own request context, so the cookies of one user, including the browser's, are never sent as
another.

`apiAs(name)` sends the identity's token for that API. An identity without a token for it uses its
saved browser login (the cookies), like `identity.api` does. It signs in on the first request, once,
and only then. The request contexts of other identities copy `baseURL`, `extraHTTPHeaders`, `httpCredentials`, `ignoreHTTPSErrors`, `proxy` and
`userAgent` from the test options.

## Security Notes

- Traces record every API request and its headers, so a trace of an authenticated call contains
  the token. Playwright cannot redact traces, so `--auth` and `--api` starters set
  `trace: 'off'`. If you opt in with the commented line in `playwright.config.ts`, a CI retry
  writes the token to `test-results/`
- Before version 1.65, Playwright also copies the whole saved login of a `uiLogin` into every trace of a
  page test, with its cookies and stored values. Update Playwright before you turn traces on
- An HTML report holds the token whenever a request got no response, whatever the trace setting.
  `--auth` and `--api` starters therefore default to the `list` reporter
- `list` does not redact. A failing call made directly with Playwright's `request`, or with `http`,
  prints its headers and saves them in `test-results/`. Treat CI logs of such tests, traces,
  reports and `playwright/.auth/` as secrets.
  [Traces and Reports](ci-and-debugging.md#traces-and-reports) shows which settings record a token
- The `directory` cannot be a symbolic link, and inside the working directory neither can a folder
  above it. To share a directory outside the project, configure its path instead of linking to it
- Token, OIDC discovery and `loginRequest` calls never follow redirects: a redirect is an error, so
  configure the final URL. A token endpoint found through `issuer` must
  be `https`, or loopback `http`
- Token requests run outside Playwright, so client secrets, passwords and token responses are not
  in traces. Their errors carry only the status and a recognised OAuth error code. Nothing that a
  [`uiLogin`](#logging-in-through-the-ui) does is recorded either
- Do not commit `playwright/.auth/`. Its `.gitignore` covers it, but a `git add -f` would still
  add it. The cache file names hold a salted hash of the secrets; the salt is in the same folder,
  so keep the folder private. Never put it in a CI cache
- `jwt()` checks that the key suits the algorithm:
  - `HS256`: a shared secret
  - `RS256` and `PS256`: an RSA private key
  - `ES256`: a P-256 key
  - `EdDSA`: an Ed25519 or Ed448 key
- Unsigned (`alg: none`) tokens cannot be made

## Limitations

- `undefined` does not unset a default identity, because it means "not set". Declare an identity
  with no token or login, such as `guest: {}`, and choose that
- Not supported: interactive Authorization Code with PKCE, the device code grant, token
  revocation, and mutual TLS. For mTLS, use Playwright's `clientCertificates` option
