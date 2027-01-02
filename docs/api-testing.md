# API Testing

Typed API tests from an OpenAPI document. For a GraphQL API, see [GraphQL](graphql.md).
[Back to the index](README.md).

`generate-api` reads an OpenAPI 2.0 (Swagger), 3.0, 3.1 or 3.2 document for each API in
your `playwright.config.ts` and writes:
- types and an SDK for every operation, built with `@hey-api/openapi-ts` when you generate (it is
  not imported at runtime);
- a Zod schema per response, so the tests also check that the API keeps to its contract;
- a typed client, by endpoint or by operation, that sends requests through Playwright's `request` context, so calls appear in
  traces and, through a page's `request`, use its cookies

**On this page:** [Quick Start](#quick-start) · [Choosing a Client](#choosing-a-client) ·
[Endpoints](#endpoints) · [Streams](#streams) · [Mocking in Page Tests](#mocking-in-page-tests) · [Filtering](#filtering) · [Testing Failures](#testing-failures) ·
[Errors](#errors) · [Configuration](#configuration) · [Several APIs](#several-apis) ·
[Schema URLs and Offline Runs](#schema-urls-and-offline-runs) ·
[Schemas Behind a Sign-In](#schemas-behind-a-sign-in) ·
[Limits on External References](#limits-on-external-references) · [Credentials](#credentials) ·
[Naming](#naming) · [Generated Files](#generated-files) · [Upgrading](#upgrading) ·
[Importing Outside Playwright](#importing-outside-playwright) · [Notes](#notes)

## Quick Start

1. **Create a project.** `--api` adds an `api` setting to `playwright.config.ts`, a schema folder
   with a small example, the `api:generate` script, `zod` and the two `@hey-api` generator packages.
   It also adds `tests/tags.ts` and an `api` project, which runs the tests tagged `@api` once, not in
   each browser:

   ```sh
   npx pw-booty-strap my-tests --api --install
   cd my-tests
   ```

   `--install` also writes the client for the example schema, `docs/api-schema/example.yaml`. After
   changing the schema or the config, run `npm run api:generate`.

2. **Run the example.** `npm test` runs `tests/example-api.spec.ts` too. It calls the example API through the
   typed client, and the response is checked against the schema. The test starts a small server to answer, so
   it needs no other API. In your own project after `add api`, create this file yourself:

   ```ts
   // tests/example-api.spec.ts
   import { once } from 'node:events';
   import { createServer } from 'node:http';
   import { expect, test } from './api/index.js';
   import { TAGS } from './tags.js';

   test.use({
     // A small server stands in for the example API, so this test passes offline. Delete this file when
     // you put your own API in playwright.config.ts: its tests need only the part below.
     apiBaseUrls: async ({}, use) => {
       const server = createServer((_request, response) => {
         response.writeHead(200, { 'content-type': 'application/json' });
         response.end(JSON.stringify({ ok: true }));
       });
       await once(server.listen(0, '127.0.0.1'), 'listening');
       const address = server.address();
       if (address === null || typeof address === 'string') {
         throw new Error('No TCP port.');
       }
       await use({ example: `http://127.0.0.1:${String(address.port)}` });
       server.close();
     },
   });

   test('the status endpoint is typed and validated', { tag: [TAGS.layer.api] }, async ({ api }) => {
     const status = await api.example.endpoint('/status').get();

     expect(status.ok).toBe(true);
   });
   ```

   Each API has a slug, which is `example` here. The generated `tests/api/index.ts` exports a `test` with
   an `api` fixture, which has one typed client per slug.

3. **Use your own API.** [Backends](backends.md) says where each framework keeps its document. In
   `playwright.config.ts`, set `schema` to its URL or file, and `baseUrl` to the address of a test
   environment. Keep the rest of your config:

   ```ts
   // playwright.config.ts
   import { defineConfig } from 'pw-booty-strap';

   export default defineConfig({
       testDir: './tests',
       api: { shop: { schema: 'docs/api-schema/shop.yaml', baseUrl: 'http://localhost:4000' } },
       apiOptions: { cleanUp: true },
   });
   ```

   Then replace the example: delete `tests/example-api.spec.ts` and the folder `tests/api/example/`, and run
   `npm run api:generate`.

4. **Read something from it.** Write a test that only reads, with a path of your own, and run `npm test`. If
   your API needs a sign-in, see [Credentials](#credentials):

   ```ts
   // tests/products.spec.ts
   import { expect, test } from './api/index.js';
   import { TAGS } from './tags.js';

   test('lists the products', { tag: [TAGS.layer.api] }, async ({ api }) => {
       const products = await api.shop.endpoint('/products').get();
       expect(products.length).toBeGreaterThan(0);
   });
   ```

5. **Have tests written, if you like.** They create, change and delete records, so they are off until you
   ask, and need a test environment: see [Generated API Tests](generated-tests.md#setup).

The same call by its `operationId` gives the response too:

```ts
const { data, response } = await api.example.getStatus();
```

Give your API tests the tag, as in `{ tag: [TAGS.layer.api] }`, so that they run in the `api` project.
See [Tags](tags.md).

## Choosing a Client

| You want                                             | Use                        | What you get                                                     |
| ---------------------------------------------------- | -------------------------- | ---------------------------------------------------------------- |
| Typed calls in a test, with or without a page        | `api.<slug>` fixture       | A typed client per API, checked against the schema.              |
| The API behind a page, sharing the browser's cookies | `api` on a page with `api` | The same typed client, or one endpoint of it.                    |
| A plain request, with no schema                      | `http` fixture             | Playwright requests to `use.apiUrl`, returning an `APIResponse`. |

The `api` fixture comes from the generated `tests/api/index.js`. `http` needs no generation.

## Endpoints

With the `api` fixture, open an endpoint by its path in the schema. Your editor completes the paths, and types
the arguments and results:

```ts
const users = api.users.endpoint('/users');

const ada = await users.post({ name: 'Ada' });
await users.get(); // every user
await users.get(ada.id); // one user
await users.put(ada.id, { name: 'Ada Lovelace' });
await users.delete(ada.id);
```

Delete what your tests create, or let [`cleanUp`](cleaning-up.md) do it after each test.

### Endpoints on Pages

A page can name the endpoint that its data comes from. There, `api` is the API's slug, `endpoint` is a path
in its schema, and `path` is still the page's own address in the browser:

```ts
// tests/pages/users.page.ts
import { definePage } from 'pw-booty-strap/pom';

export class UsersPage extends definePage({
    path: '/admin/users',
    api: 'users',
    endpoint: '/users', // your editor completes the paths of the schema
}) {}
```

The page's `api` then has one method for each HTTP method that the schema declares for that path.
Anything else is a compile error. `endpoint` may also be an item path, such as
`/users/{id}`, for a page about one item:

```ts
const users = await web.open(UsersPage);

const ada = await users.api.post({ name: 'Ada' });
await users.api.get(); // every user
await users.api.get(ada.id); // one user
await users.api.put(ada.id, { name: 'Ada Lovelace' });
await users.api.delete(ada.id);
```

- **Arguments** always come in the order identifier, body, options, without those that the operation
  does not have. The options are `query`, `headers` and `signal`
- **Identifiers** have the name and type that the schema gives them, such as a number or a UUID. An
  item (`/users/{id}`) belongs to the endpoint above it (`/users`). A path with several takes an
  object: `orders.get({ id, orderId })` for `/users/{id}/orders/{orderId}`. An empty identifier is
  refused, so `delete('')` never reaches `/users/`
- **Results** are the validated response body. `head` and `options` give the response's `Headers`
  instead. An error status throws [`ApiError`](#errors)
- **The response** comes too with `.withResponse`, on every method:
  `const { data, response } = await users.post.withResponse({ name: 'Ada' });`
- **One-off endpoints**, such as `/settings`, have no identifier: `get()` gives the object

When a page names an `api`, `this.api` is the typed client, even if the page also has an `apiUrl`.

A page's client follows the test exactly as the `api` fixture does: the same `apiBaseUrls`, identity and
`retryOnUnauthorized`. The one difference is cookies: a page shares them with its browser, unless
the API and the browser have [different users](authentication.md#choosing-an-identity).

| The page gets                                       | Base URL           | Identity   | Retry policy |
| --------------------------------------------------- | ------------------ | ---------- | ------------ |
| A slug, or a registered definition                  | With `apiBaseUrls` | The test's | The test's   |
| A registered definition with its own `baseUrl`      | The definition's   | The test's | The test's   |
| A definition that is not in the registry            | The definition's   | None       | The test's   |
| A definition, in a browser context that you created | The definition's   | None       | The default  |

Popups and other pages of the test's own browser context count as the test's.

### Calls by Operation

Every operation can also be called by name, which gives the response as well as its body:

```ts
const { data, response } = await api.users.createUser({ body: { name: 'Ada' } });
expect(response.status).toBe(201);
```

A page that names an `api` and no `endpoint` has this client as `this.api`.

### Files

Send a file as a `File` or a `Blob`, wherever the schema has a `multipart/form-data` field with
`format: binary`. An answer that is a file comes back as a `Blob`:

```ts
import { readFile } from 'node:fs/promises';

const file = new File([await readFile('tests/files/cat.png')], 'cat.png', { type: 'image/png' });
await api.shop.addPhoto({ body: { file } });
```

When any file will do, `sampleFile` makes a small one, so that you need none of your own. Text, CSV,
JSON, PNG, GIF, JPEG and PDF files are valid ones:

```ts
import { sampleFile } from 'pw-booty-strap/api';

await api.shop.addPhoto({ body: { file: sampleFile('image/png') } });
```

## Streams

Some operations answer bit by bit, such as a feed of prices or the reply of a chatbot. When the schema
says that an answer is `text/event-stream` or JSON Lines, such as `application/jsonl`, its call has a
`stream`:

```ts
const updates = api.shop.endpoint('/stock/updates');

// The first item that matches. Start to listen, then make it happen.
const soldOut = updates.get.stream().find(({ data }) => data.stock === 0);
await api.shop.endpoint('/products').patch(1, { stock: 0 });
expect((await soldOut).data.productId).toBe(1);

// The first three items, or fewer when the stream ends before.
const three = await updates.get.stream().take(3);

// One at a time, until you stop.
for await (const { data } of updates.get.stream()) {
    if (data.stock < 5) {
        break;
    }
}
```

- `stream` takes the arguments of the plain call, also by operation, as in `api.shop.watchStock.stream()`.
  Where an operation has other ways to answer too, the plain call still works
- An item is `{ data, event, id }`. `data` is typed, and checked against the schema of one item.
  `event` and `id` are there when the server sends them
- Nothing is sent until you read. The connection closes when you stop, and also when a test fails
  inside the loop. `take(0)` only checks that the stream opens
- A stream in which nothing happens keeps a test waiting until it times out. To stop earlier, pass
  `{ signal: AbortSignal.timeout(5_000) }`
- Many APIs of language models only stream when the body has `stream: true`. Their last event, `[DONE]`,
  ends the stream

**What is different from other calls.** Playwright gives an answer only when all of it is there, so
streams are read with Node's own `fetch`. They send your credentials and the cookies of the test, and
follow the same rules for redirects and errors. But they are not in traces, and leave out what only
Playwright knows: `extraHTTPHeaders`, `httpCredentials`, `proxy`, `ignoreHTTPSErrors` and
`clientCertificates`. For a server with a certificate of your own, set `NODE_EXTRA_CA_CERTS`.
Cookies that the answer sets are not kept.

## Mocking in Page Tests

A page object can name an API instead of a URL. `util.network.mock.operation` answers one operation
with a body that is checked against its response schema before it is served:

```ts
// tests/pages/status.page.ts
import { BasePage } from 'pw-booty-strap/pom';

export class StatusPage extends BasePage<{ api: 'example' }> {
    public readonly path = '/';

    public async mockStatus(): Promise<void> {
        await this.util.network.mock.operation('example', 'getStatus', { ok: true });
    }
}
```

```ts
// tests/status-page.spec.ts
import { test } from './api/index.js';
import { StatusPage } from './pages/status.page.js';

test('the page runs with a mocked status', async ({ web }) => {
    const page = web.create(StatusPage, { api: 'example' });
    await page.mockStatus(); // register mocks before the page makes its requests
    await page.goto();
});
```

**Give only what matters.** The fields that you leave out are made from the schema, at any depth, and you get
the whole body back to compare the page with:

```ts
const { mock } = page.util.network;
const order = await mock.operation('shop', 'getOrder', { status: 'shipped' });
const products = await mock.operation('shop', 'listProducts', [{}, {}, { stock: 0 }]); // three of them
const user = await mock.operation('shop', 'getUser'); // all of it, or one item for a list
```

- Made-up values are plain and the same each time: `1`, `First name`, `test@example.com`
- Only required fields are made. An object that does not say which it requires gets them all
- A body that is complete already is served as it is
- If a text needs a pattern that is not easy to meet, the error names the field, so that you can give it
- For a file, such as an image, use Playwright's `page.route`

A mock resolves its base URL in the same way as [a page's client](#endpoints-on-pages). The mock of
a path with a parameter, such as `/users/{id}`, also answers its neighbours, such as `/users/me`. If
you mock both, register `/users/me` last: the newest mock that matches wins.

## Filtering

`filterBy` lists the items that match, on any endpoint whose `GET` lists objects. Your editor
completes the fields and checks their values:

```ts
await users.api.filterBy({ name: 'Ada' });
await users.api.filterBy({ address: { city: 'Leeds' } }); // some fields of a nested object
await users.api.filterBy({ name: 'Ada' }, { query: { page: 2 } }); // with other parameters
```

| `filter`           | What is sent                                              | What is checked in the test | Criteria are         |
| ------------------ | --------------------------------------------------------- | --------------------------- | -------------------- |
| `"auto"` (default) | Criteria with a query parameter of the same name and type | Everything                  | Fields of an item    |
| `"query"`          | Everything                                                | Nothing: the API is trusted | The query parameters |
| `"local"`          | Nothing                                                   | Everything                  | Fields of an item    |

Set it for every API or for one in [`playwright.config.ts`](#configuration), for a page
with `filter` beside `endpoint`, or for one client:

```ts
await api.users.endpoint('/users', { filter: 'query' }).filterBy({ search: 'ada' });
```

Choose `"local"` when a parameter shares its name with a field but means something else, since
`"auto"` cannot see the items that the API leaves out.
- `filterBy` makes one request. When the API returns its list in pages it sees one page, so choose
  the page, or a larger one, with `query`
- Values are compared exactly. For anything else, filter the result of `get()`. Fields that hold a
  list are not offered
- The items may be the response itself or in a wrapper, such as `{ "items": [], "total": 0 }`. When
  a wrapper has several lists there is no `filterBy`, and `generate-api` says so

## Testing Failures

The typed calls refuse a request that does not match the schema, and throw on an error status. To
test how the API fails, use `.raw`, on every endpoint method:

```ts
const users = api.users.endpoint('/users');

const missing = await users.get.raw(999_999);
expect(missing.status).toBe(404);

const rejected = await users.post.raw({ name: 42 }); // not what the schema allows
expect(rejected.status).toBe(400);

const anonymous = await users.post.raw(undefined, { anonymous: true }); // no body
expect(anonymous.status).toBe(401);
```

- Neither the input nor the response is checked, and no status is an error. The result is
  `{ status, headers, body }`, with `body` as `unknown`
- Arguments keep the order of the typed call, so a method with a body takes its options second.
  Where a method works on both the endpoint and its items, a plain value that comes first is an
  identifier, and `undefined` there is refused. An empty identifier, `"."` and `".."` are still refused
- The options are `query`, `headers`, `signal` and `anonymous`
- `{ anonymous: true }` sends no credentials, and none of the test's cookies, extra headers or HTTP
  credentials. Playwright's `clientCertificates` are still sent, because a server that requires one
  would not answer at all
- A `401` is returned as it is: credentials are not renewed
- It still throws when there is no response, or a credential is missing

`raw` waits for the whole answer, so on a [stream](#streams) use it only for a refusal.

Operations called by name, and `filterBy`, have no `raw`.

## Errors

| Thrown               | When                                           | Properties                                          |
| -------------------- | ---------------------------------------------- | --------------------------------------------------- |
| `ApiError`           | The server answers with an error status        | `status`, `method`, `path`, `operationId`, `body`   |
| `ApiValidationError` | A request or a response body does not match    | `issues`, `status`, `method`, `path`, `operationId` |
| `Error`              | No response: no credential, connection refused | A message that names the operation                  |

`path` is the template, such as `/users/{id}`, never the URL that was sent. An `ApiValidationError`
without a `status` means that the request was not sent. A bodyless success, such as `204`, returns
`undefined`.

```ts
await expect(api.users.endpoint('/users').get(999_999)).rejects.toMatchObject({
    name: 'ApiError',
    status: 404,
    path: '/users/{id}',
});
```

Messages show the method, the path template and the status or a known reason. They never show the
URL, header values or Playwright's own message, and leave out the response body, which can hold
secrets. `ApiError.body` is whatever the server sent, so treat it as untrusted. To see Playwright's
log, which can contain secrets, run with `DEBUG=pw:api`.

### Response Bodies in Messages

`includeErrorBody: true` adds the response body, shortened, to an `ApiError`'s message. It is off by
default, because messages end up in reports and CI logs. Set it in the
[config](#configuration), for every API or one, then run `api:generate`. Or pass it to
`createApiTest` in your own file, which overrides the config:

```ts
// tests/debug-test.ts
import { createApiTest } from 'pw-booty-strap/api';
import { REGISTRY } from './api/index.js';

export const { test, expect } = createApiTest(REGISTRY, { includeErrorBody: true });
```

If you have [identities](authentication.md#api-integration), pass `identities` here too.

## Configuration

List your APIs in `playwright.config.ts`, with the `defineConfig` of this package. It takes every
Playwright setting, and `api`, `apiOptions` and [`ui`](generated-ui-tests.md) besides:

```ts
// playwright.config.ts
import { devices } from '@playwright/test';
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    use: { baseURL: 'http://localhost:3000' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

    api: {
        users: {
            schema: 'https://api.example.com/openapi.json',
            baseUrl: process.env['USERS_API_URL'] ?? 'http://localhost:3000/api',
        },
    },
});
```

Each API needs a camelCase name, such as `users` or `billingV2`, and tests call it by that name:
`api.users`. All of its settings are optional:

| `api.<name>`            | Default                                               | Meaning                                                                                                                                                                                                                             |
| ----------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema`                | `docs/api-schema/<name>.json`, `.yaml` or `.yml`      | A URL, a file or a list of files, or `{ url, identity }` for a [URL that needs a sign-in](#schemas-behind-a-sign-in). A URL is saved as a snapshot (see below).                                                                     |
| `type`                  | what the schema looks like                            | `'openapi'` or `'graphql'`. Only for a [GraphQL address](graphql.md#schemas-from-an-address) that does not end in `/graphql`.                                                                                                       |
| `baseUrl`               | the spec's first server, else `http://localhost:3000` | Absolute http(s) URL that requests go to. The generator warns when it falls back. Override per test with `test.use({ apiBaseUrls: { <name>: url } })`.                                                                              |
| `filter`                | `apiOptions.filter`                                   | How [`filterBy`](#filtering) finds its matches in this API.                                                                                                                                                                         |
| `includeErrorBody`      | `apiOptions.includeErrorBody`                         | Shows this API's [response bodies](#response-bodies-in-messages) in `ApiError` messages.                                                                                                                                            |
| `cleanUp`               | `apiOptions.cleanUp`                                  | Set `false` to leave what tests create in this API alone. See [Cleaning Up](cleaning-up.md).                                                                                                                                        |
| `generateTests`         | `apiOptions.generateTests`                            | Set `false` to write no tests for this API, or [leave out kinds](generated-tests.md#excluding-tests). See [Generated API Tests](generated-tests.md). Generated tests create, change and delete records: use a test environment.     |
| `allowPermanent`        | `apiOptions.allowPermanent`                           | `true` runs the generated tests of this API whose data cannot be deleted. `false` skips them. See [Throwaway Environments](generated-tests.md#throwaway-environments).                                                              |
| `refusals`              | `apiOptions.refusals`                                 | The statuses that count as a refusal in this API's generated tests. See [Refusal Statuses](generated-tests.md#refusal-statuses).                                                                                                    |
| `requireBodies`         | `true`                                                | Makes POST, PUT and PATCH request bodies required when the spec does not say so.                                                                                                                                                    |
| `requireResponseFields` | `false`                                               | Makes every property of a schema used only by responses required. Schemas shared with request bodies are left alone, and the generator warns about them.                                                                            |
| `resources`             | `{}`                                                  | For the [resource types](#naming). Corrects the guessed resource and operation for a route. Keys are `"METHOD /path"`; values are `{ resource: "User", operation: "update" }`, where `operation` is any CRUD name except `partial`. |

`apiOptions` holds what every API shares. Most projects can leave it out:

| `apiOptions`       | Default                      | Meaning                                                                                                                                                                                                                                                                     |
| ------------------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `output`           | `"tests/api"`                | Folder for generated files. Must be relative and must not contain `..`.                                                                                                                                                                                                     |
| `identities`       | `"tests/auth/identities.ts"` | File of [identities](authentication.md#api-integration) to link. A file that you name here must exist. Same rules as `output`.                                                                                                                                              |
| `filter`           | `"auto"`                     | How [`filterBy`](#filtering) finds its matches: `"auto"`, `"query"` or `"local"`.                                                                                                                                                                                           |
| `includeErrorBody` | `false`                      | Shows [response bodies](#response-bodies-in-messages) in `ApiError` messages.                                                                                                                                                                                               |
| `cleanUp`          | `false`                      | Deletes what tests create through your APIs. Takes `true` or `{ identity }`; see [Cleaning Up](cleaning-up.md).                                                                                                                                                             |
| `generateTests`    | `false`                      | Makes `generate-api` write tests too. Takes `true`, or an object that [leaves out kinds](generated-tests.md#excluding-tests). It needs `cleanUp`; see [Generated API Tests](generated-tests.md). Generated tests create, change and delete records: use a test environment. |
| `allowPermanent`   | `false`                      | Runs generated tests whose data cannot be deleted. See [Throwaway Environments](generated-tests.md#throwaway-environments).                                                                                                                                                 |
| `refusals`         | the usual ones               | The statuses that count as a refusal in generated tests, such as `{ brokenValues: [400, 409] }`. See [Refusal Statuses](generated-tests.md#refusal-statuses).                                                                                                               |

Run `api:generate` after changing any of these, except `allowPermanent`, which applies on the next test
run. The command finds the same `playwright.config.*` file that Playwright does. Pass `--config <path>`
for another.

**What the config file can contain.** Playwright compiles the config, but `generate-api` loads it
with Node, which allows less. In that file, and in files it imports:
- import files by relative path, not by an alias such as `@/env`;
- import types with `import type`;
- use a plain object or constant in place of an `enum`

Your tests and page objects have none of these limits, and neither does `generate-api` when Bun runs
it.

## Several APIs

Give each API an entry, and every test can call all of them:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'shop-api.yaml', baseUrl: 'http://localhost:3000/api' },
        delivery: { schema: 'delivery-api.yaml', baseUrl: 'http://localhost:4000/api' },
    },
});
```

```ts
test('an order becomes a parcel', async ({ api }) => {
    const order = await api.shop.endpoint('/orders').post({ postcode: 'SW1A 1AA' });

    const parcels = await api.delivery.endpoint('/parcels').filterBy({ orderId: order.id });
    expect(parcels).toHaveLength(1);
});
```

A page names the API that its data comes from, as in `definePage({ path, api: 'delivery' })`. When
the APIs belong to different owners, give your identities
[a token for each](authentication.md#one-user-several-apis). The
[examples](examples.md) test two sites and three APIs together.

## Schema URLs and Offline Runs

A URL is downloaded as JSON or YAML, its `$ref`s are resolved against that URL, and the bundled, self-contained
result is saved to `docs/api-schema/snapshots/<slug>.json`. Commit it so the generator can run without the
network. Keep your own schemas out of that folder: the generator stops rather than replace a file there
that it did not write. The snapshot is replaced only after a download bundles successfully, so a failed refresh
keeps the previous one.

The schema's URL and the API's `baseUrl` are separate settings, and may be on different hosts. The
schema is downloaded each time you run `api:generate`, never while tests run.

When the download fails, or you pass `--offline`, the generator uses that snapshot and prints a
warning. A `401` or `403` stops it instead, so that an old snapshot is not used unnoticed. `--offline` never makes a request, and rejects a snapshot that still has external
`$ref`s. Local files are read as they are and never changed. Multiple files are merged, and a
duplicate path or component is an error.

## Schemas Behind a Sign-In

When the server gives the schema only to some people, name one of your
[identities](authentication.md) to download it as:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: {
            schema: { url: 'https://shop.example.com/openapi.json', identity: 'admin' },
        },
    },
});
```

- The identity needs a token: a credential named after the API, or else its main `token`, as for
  [calls to the API](authentication.md#one-user-several-apis). A browser login cannot be used
- The token goes in `Authorization`, with its type, such as `Bearer`. For an API key, name its header:
  `{ url, identity, header: 'X-API-Key' }`. The header then holds the token by itself
- It is sent only to the schema's own origin, and is not saved in the snapshot. A `401` is retried once
  with a new token
- Without a usable token, or when the server answers `401` or `403`, the generator stops before it
  changes any client. `--offline` needs no identity
- `generate-api` loads the identities file with Node, so that file has the same limits as
  [the config file](#configuration)

## Limits on External References

A schema is untrusted input, so generation stops with a `RefPolicyError` when a schema:
- is a file with a `$ref` to a URL, or to a file outside the project and the schema's own folder;
- is a URL with a `$ref`, or a redirect, to another origin;
- is a URL that holds a user name or password (set an [identity](#schemas-behind-a-sign-in) instead);
- pulls in more than 200 documents

A document over 32 MiB is refused and a request times out after 30 seconds. All the documents of
one schema together may total 64 MiB, and loading them all may take two minutes. A YAML
document counts with its aliases written out. To use a schema that needs another origin, download it and the
files it references into the project. A policy error never falls back to the snapshot.

## Credentials

`generate-api` writes `auth.ts` once, with one function per security scheme that an operation
uses. Each function returns the credential, and by default reads an environment variable named
`<SLUG>_<SCHEME>` in upper case, such as `USERS_API_KEY_AUTH`. Bearer, OAuth 2 and OpenID Connect
schemes first ask `tokenFor` for the test's API identity: see
[which token each API gets](authentication.md#one-user-several-apis). The
environment variable is read only when the call runs as nobody. An identity without a token for the
API uses its saved browser login instead. With no credential and no saved login, the call fails.
A `401` is retried once with renewed credentials, unless `createApiTest` has
`retryOnUnauthorized: false`.

```ts
// tests/api/users/auth.ts (generated once; yours to edit)
import type { TApiAuth } from 'pw-booty-strap/api';

export const AUTH: TApiAuth<'ApiKeyAuth'> = {
    ApiKeyAuth: () => process.env['USERS_API_KEY_AUTH'] ?? '',
};
```

A credential header that you pass in a call's `headers`, such as `Authorization` or the API key's
header, is sent instead of the identity's.

Credentials are sent only to operations whose `security` lists the scheme:
- an API key goes in the header, query parameter or cookie that the spec names. Playwright sends no
  other cookies with a request that has a cookie key, so not those of a browser login either;
- an HTTP bearer token, and an OAuth 2 or OpenID Connect token, goes in `Authorization: Bearer`;
- HTTP basic takes `"user:password"` from the function

Other schemes, such as digest, are not supported: calls to operations that use them fail with an
error. An `AbortSignal` cancels a call.

Redirects are followed by the toolkit (`redirect: 'follow' | 'manual' | 'error'` is honoured).
One is not: a `DELETE` that is redirected to an address that does not end in the same item, such as
from `/notes/7` to `/notes`. Repeating it there could empty the list, so the call fails with the
status of the redirect. A `303` is followed with `GET`, as always.

When a redirect leaves the API's origin, the toolkit drops:
- `Authorization`, `Proxy-Authorization`, `Cookie` and the API's key headers;
- every query parameter named after one of the API's query keys, ignoring case, whoever set it.
  A parameter that the destination needs is dropped too if it has the same name

It also sends that hop through a temporary request context, so the test context's credentials stay
behind: `extraHTTPHeaders`, cookies, `storageState` and `httpCredentials`. A user name or password
in the `Location` is dropped. What follows from that:
- Another port or scheme is another origin, so a redirect from `http` to `https` loses credentials.
  Set the API's base URL to the final origin
- A single sign-on redirect does not see the browser's cookies, and the cookies that another origin
  sets last only for that chain
- A hop back to the first origin uses the test's context again
- The temporary context takes `proxy`, `ignoreHTTPSErrors`, `userAgent` and client certificates
  from `use`, not from a context that you created yourself
- A `307` or `308` resends the body to the new origin, and other headers that you passed to the
  call go with it

There is no option to forward credentials. Use `redirect: 'manual'` and send the next request
yourself when you mean to. This covers typed clients only: `http`, and a page's `api` made from an
`apiUrl`, are plain Playwright requests and follow Playwright's own redirect behaviour.

To fetch tokens instead of reading environment variables, see [Authentication](authentication.md).

## Naming

Names come from the spec's `operationId`s, or from the method and path when there is none.

| Name               | Example                         | Source                                                                                                                                                           |
| ------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SDK function       | `createUser`, `deleteUsersById` | The `operationId` in camelCase, or method and path when it has none. Duplicates get a number (`getUser2`). The original id is kept as `x-original-operation-id`. |
| Operation request  | `TCreateUserRequest`            | The SDK's inputs: `body`, `path`, `query` and `headers`, as applicable.                                                                                          |
| Operation response | `TCreateUserResponse`           | The success body, or `unknown` when the spec has none. Its Zod schema is `zCreateUserResponse`.                                                                  |
| Resource request   | `TUserRequest<"create">`        | Bodies by CRUD name: `create`, `update`, `replace`.`partial` is a deep-partial copy of the base entry.                                                           |
| Resource response  | `TUserResponse<"read">`         | Responses by CRUD name: `create`, `read`, `list`, `update`, `replace`, `delete`.`partial` is a deep-partial copy of the base entry.                              |
| Registry constant  | `USERS_API`, `BILLING_V2_API`   | `<SLUG>_API`, with the slug in UPPER_SNAKE_CASE.                                                                                                                 |
| Operations type    | `IUsersOperations`              | `I<Slug>Operations`. Every other type of the API derives from it.                                                                                                |

The CRUD name is guessed from the route:

| Method   | On a collection, such as `/users` | On an item, such as `/users/{id}` |
| -------- | --------------------------------- | --------------------------------- |
| `GET`    | `list`                            | `read`                            |
| `POST`   | `create`                          |                                   |
| `PUT`    |                                   | `replace`                         |
| `PATCH`  |                                   | `update`                          |
| `DELETE` |                                   | `delete`                          |

A one-off endpoint such as `/settings` is named like an item. Other routes get no resource alias until
`resources` names one.

## Generated Files

| Path                                    | Owner              | Notes                                                                                                                                                                                                                      |
| --------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `playwright.config.ts`                  | you                | Holds your `api` setting.                                                                                                                                                                                                  |
| `docs/api-schema/snapshots/<slug>.json` | generator          | Snapshot of a URL schema. Rewritten only when the document changes.                                                                                                                                                        |
| your local schema files                 | you                | Read and never changed.                                                                                                                                                                                                    |
| `tests/api/<slug>/generated/`           | generator          | hey-api output (types, Zod schemas, SDK and client). Replaced on every run. Do not edit.                                                                                                                                   |
| `tests/api/<slug>/index.ts`             | generator          | Operation types, resource aliases, endpoints and `<SLUG>_API`. Replaced on every run, only if it still starts with the ``// Generated by `pw-booty-strap`. DO NOT EDIT.`` line; otherwise it is left alone with a warning. |
| `tests/api/<slug>/auth.ts`              | you (created once) | Credentials. Written only when the API has security schemes.                                                                                                                                                               |
| `tests/api/index.ts`                    | generator          | The registry, plus the `test` and `expect` you import.                                                                                                                                                                     |
| `tests/api/clean-up.ts`                 | generator          | Run by the `clean-up` command. Written with [`cleanUp`](cleaning-up.md).                                                                                                                                                   |
| `tests/api/<slug>/test-data.ts`         | you (created once) | Your values, and who may do what, for the [generated tests](generated-tests.md).                                                                                                                                           |
| `<testDir>/generated/api/`              | generator          | The [generated tests](generated-tests.md), in `<slug>/` with a folder for each endpoint. Do not edit.                                                                                                                      |

## Upgrading

The `@hey-api` packages are optional peers at exact versions. After upgrading this package, upgrade
them in the same command, or npm fails with `ERESOLVE`. Read the versions that it needs, then
install all three:

```sh
npm view pw-booty-strap@latest peerDependencies
npm install --save-dev --save-exact pw-booty-strap@latest @hey-api/openapi-ts@<version> @hey-api/json-schema-ref-parser@<version>
npm run api:generate
```

When a generator package is missing, `generate-api` stops and prints the command that installs it.
When one is installed at another version, it warns, prints the command and carries on.

## Importing Outside Playwright

Playwright loads the generated folder as it is. Plain Node does not: the files import each other
with `.js` names, and Node's type stripping does not map those to the `.ts` files. So
`node -e "import('./tests/api/index.ts')"` fails:

```text
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../tests/api/shop/index.js' imported from .../tests/api/index.ts
```

You meet this when a script of your own, such as one that seeds data, imports the generated clients
and is run with `node`. Run that script with Bun, which does map the names, or move the work into a
Playwright test or setup project.

## Notes

- 64-bit integers (`int64`, `uint64`) are typed and returned as `number`, and any whole number is
  accepted. JSON parsing rounds those beyond `Number.MAX_SAFE_INTEGER`, so do not compare their last
  digits
- A `date-time` may end in `Z` or in an offset, such as `+01:00`
- `deepObject` query parameters that are objects are sent as `deepObject`. A style that cannot be
  sent, such as `deepObject` on a list, becomes `form`, with a warning
- `multipleOf` is not checked, in requests or responses, because hey-api does not generate it
- A `pattern` that is not a JavaScript regular expression, such as `(?i)abc`, is not checked, and
  `generate-api` warns about it
- A path parameter that the schema does not describe is typed as text, with a warning
- XML is not supported: the client sends an XML body as JSON, and does not turn an XML answer into an
  object. When an operation offers JSON as well, the client uses JSON
- `TRACE` operations are left out with a warning, because `fetch` cannot send them. So are
  [some parts of OpenAPI 3.2](backends.md#openapi-32)
- A schema with no operations still generates, with a warning, but its client has no methods. The
  `schema` setting usually points at the wrong file
- An operation called `endpoint` is renamed `endpoint2`, because clients have a method of that name
- Credentials are sent through Playwright's request context, so traces and reports contain them,
  even though this package's errors do not. Playwright records each request's URL as a report
  step. When a request gets no response it also records every header, even if the test passes. The
  HTML report shows both, so `--api` and `--auth` starters use the `list` reporter and
  `trace: 'off'`. To opt in to HTML or traces, replace that line in `playwright.config.ts` with the
  commented one below it. Do not share traces, reports or `test-results/` from runs that use real
  secrets
- `generate-api` refuses to write through a symbolic link, in the output or snapshot paths, and
  then writes nothing. The project root may itself be a link, and so may your existing
  `auth.ts`, which it never writes. With `--offline`, a linked snapshot can still be read
- If an operation allows several credential alternatives, the first alternative whose credentials
  are all non-empty is used
