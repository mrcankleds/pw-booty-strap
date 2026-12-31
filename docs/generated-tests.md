# Generated API Tests

Get tests for every endpoint of your API, written from its schema and run by Playwright with your
own tests. For a GraphQL API, see [GraphQL](graphql.md#generated-tests).
[Back to the index](README.md).

**On this page:** [Setup](#setup) · [A Generated Test](#a-generated-test) ·
[Test Coverage](#test-coverage) · [Running Tests by Tag](#running-tests-by-tag) ·
[Test Data](#test-data) ·
[Throwaway Environments](#throwaway-environments) · [Refusal Statuses](#refusal-statuses) ·
[Excluding Tests](#excluding-tests) · [Permissions](#permissions) ·
[Files](#files) · [Skipped Tests](#skipped-tests) · [Better Tests from a Better Schema](#better-tests-from-a-better-schema) ·
[Using the Values in Your Own Tests](#using-the-values-in-your-own-tests) ·
[Notes](#notes)

## Setup

Set two options. The tests need `cleanUp`, so that what they create is [deleted](cleaning-up.md).

> **Warning:** generated tests create, change and delete records at the API's `baseUrl`, or at the
> schema's first server when there is none. Use a test environment.

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'docs/api-schema/shop.yaml' },
    },
    apiOptions: {
        cleanUp: true,
        generateTests: true,
    },
});
```

Then run `npx pw-booty-strap generate-api`. Beside the [typed client](api-testing.md), you get:

```text
tests/
├── api/shop/test-data.ts        yours: created once, never overwritten
└── generated/api/shop/          written on every run
    ├── data.ts                  what all the tests share
    ├── index.ts                 what your own tests can import
    └── products/                one folder for each endpoint
        ├── data.ts              the values its tests send
        ├── crud.spec.ts         each method works
        ├── validation.spec.ts   limit values are accepted, broken values are refused
        ├── access.spec.ts       requests without a sign-in
        ├── permissions.spec.ts  who may do what, in a project with identities
        └── no-changes.spec.ts   tests that only read
```

A file is only written when it has tests. In reports, the tests of each file are grouped, such as
under `/products CRUD tests`.

## A Generated Test

This comes from the example shop's `products/crud.spec.ts`, with only its `PUT` test. It replaces a
product and reads it back:

```ts
import { TAGS } from 'pw-booty-strap';
// `test` and `expect` come from tests/api/index.ts, and `DATA` from the API's data.ts.
import { replacementProduct, createProduct } from './data.js';

test.describe('/products CRUD tests', { tag: DATA.tags('/products') }, () => {
    test.beforeEach(() => {
        DATA.skipListed();
    });

    // The tests run in turn. After one fails, the rest start again with these hooks.
    test.describe.configure({ mode: 'default' });

    const product = DATA.shared(createProduct);
    test.beforeAll(async ({ api }) => {
        await product.create({ api });
    });

    test('PUT /products/{id} replaces a product', { tag: TAGS.crud.update }, async ({ api }) => {
        const products = api.shop.endpoint('/products');
        const id = product.id();
        const body = await replacementProduct({ api });

        const { response } = await products.put.withResponse(id, body);

        expect(response.status).toBe(200);
        expect(await products.get(id)).toMatchObject(body);
    });
});
```

Tests that are the same for `PUT` and `PATCH`, such as those without a sign-in, are in one loop over both
methods. Each still has a title of its own, such as `PATCH /products/{id} without a sign-in is refused`.

## Test Coverage

| Request                                                                             | What passes                                     |
| ----------------------------------------------------------------------------------- | ----------------------------------------------- |
| `POST`                                                                              | It creates, and the sent fields come back       |
| `GET` of the list                                                                   | It lists                                        |
| `GET` of the list, [filtered](#filters) by a field                                  | Only records that match come back               |
| `GET` of one record                                                                 | It gives the fields the record was created from |
| `PUT`                                                                               | It replaces the record                          |
| `PATCH`                                                                             | One field changes and the others stay           |
| `DELETE`                                                                            | Reading the item then answers `404`/`410`       |
| A form, with [files](#files) in it                                                  | As for `POST`, `PUT` or `PATCH`                 |
| `GET` that answers with a stream                                                    | It opens                                        |
| `POST` that answers with a stream                                                   | Its first item matches the schema               |
| An endpoint that holds one thing, such as `/settings`                               | It is read, changed and put back                |
| `POST`, `PUT` or `PATCH` with a value at a limit of the schema                      | It is accepted                                  |
| A required field left out, or a type, allowed value, length, size or pattern broken | `400` or `422`                                  |
| No sign-in, where the operation has a security requirement                          | `401` or `403`                                  |
| An unknown identifier                                                               | `404`                                           |
| Somebody whom your [permissions](#permissions) leave out                            | They are refused                                |

`PUT`, `PATCH` and `DELETE` on a whole collection are not generated.

Does your API refuse with another status, such as `409`? [Say so in the config](#refusal-statuses).

An identifier can be text in a body and a number in the path, as in many JSON:API services, or the
other way round. The tests convert it.

The fields that come back are compared inside a wrapper too, as in `{ "data": { … } }`. Passwords and
times are not compared, because servers hide them or write them in another way. The same goes for an
object that holds one, such as the `attributes` of JSON:API.

Some tests are left out, because they would prove nothing or could harm real data:
- The test of an unknown identifier, when the schema's `maximum` for it is below `2147483647` or its
  `maxLength` below `8`, as the value might be a real record. It is also left out when the identifier
  has a `pattern`, allowed values or a text format other than `uuid`
- A test of `PUT` or `PATCH`, when no value can differ from the existing one

The tests of a file run in turn on one record, which the file creates first. They read, replace and
change it, and delete it last. Different files run in parallel, each with its own record. After a test
fails, Playwright creates a new record and runs the rest. A single test run with `--grep` has its
record too.

An endpoint that holds one thing, or has no `POST`, changes what was there before. So all tests that
change it are in `crud.spec.ts` and never run at the same time.

An endpoint that holds one thing is put back only when it was read first and a test changed it. When
it cannot be put back, for example without a `GET`, the tests that change it need
[`allowPermanent`](#throwaway-environments).

If several projects run these tests, or you start two runs in the same folder, they take turns with
that value. Runs on different machines, such as the shards of a CI job, cannot see each other. Give
each its own test environment, or run these tests on one machine only.

The limits are the shortest and longest text, the smallest and largest number, and the fewest and most
items. A test has a title such as `POST /products with the longest name is accepted`. If the API
answers `409`, the test is skipped, because another record has that value. A schema cannot say a rule
between two fields, such as closing after opening, so you may need to [`skip`](#test-data)
such a test.

### Filters

A list gets a test for each query parameter that has the name and type of a field, such as
`GET /products?name=`. The test asks for the value of a record. The answer must not be empty, and every
record in it must match. For text, a record also matches when the field contains the value, whatever its
capitals, because many APIs search that way.
- The test needs another record with a different value, or it would prove nothing. It creates a second
  one, which has a different value when the values are [unique](#better-tests-from-a-better-schema), such as
  names. If no other value is in the list, the test is skipped. To avoid that, let `post` in
  [`test-data.ts`](#test-data) be a function that gives each record its own value
- It needs a `GET` of one record that gives the field
- Not tested: required parameters, times, and names that choose a page or an order, such as `limit` and
  `sort`

## Running Tests by Tag

Every generated test has tags, such as `@api`, `@crud/create`, `@negative` and `@generated`. Run only
the tests with one tag:

```sh
npx playwright test --grep @smoke
```

`@no-changes` marks the tests that only read. [Tags](tags.md) lists every tag and shows how to add
your own.

## Test Data

Values come from the schema. Where it cannot say enough, add yours to
`tests/api/<api>/test-data.ts`, by endpoint:

| Setting                | What it gives                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `post`, `put`, `patch` | Body fields, merged over the schema's. `put` uses those of `post` when it has none                                                                                              |
| `options`              | Query and header parameters for a method, such as `{ get: { query: { year: 2030 } } }`                                                                                          |
| `parent`               | The identifier of what the endpoint belongs to. Without it, one is created if the schema can. With it, tests that change an endpoint that holds one thing need `allowPermanent` |
| `item`                 | An existing identifier, for an endpoint without a `POST`. Only read, unless `allowPermanent` is `true`                                                                          |
| `allowPermanent`       | `true` runs tests whose changes clean-up cannot undo. See [below](#throwaway-environments)                                                                                      |
| `permissions`          | [Who may do what](#permissions), in a project with identities                                                                                                                   |
| `skip`                 | Tests to skip, as their full title and the reason                                                                                                                               |
| `tags`                 | Tags to add to every test of the endpoint, such as `[TAGS.run.slow]`                                                                                                            |

A value can also be a function, or an async one that receives `{ api }`. It runs each time a test needs it.

```ts
// tests/api/users/test-data.ts
import { uniqueText, type TApiTestData } from 'pw-booty-strap/api';
// Also import the type of `test` from '../index.js'.

/** Your values, by endpoint. */
export const TEST_DATA: TApiTestData<'users', typeof test> = {
    '/users': {
        post: () => ({ email: uniqueText('sam@example.com') }),
        skip: { 'POST /users without name is refused': 'Known bug 123' },
        // This API cannot delete users, so say that those the tests create may stay.
        allowPermanent: true,
    },
};
```

Your changes apply on the next test run. You do not need to generate again.

## Throwaway Environments

Some changes cannot be undone, such as a `POST` to an endpoint without a `DELETE`. Their tests are
written, but skipped, so that they never fill up an environment that you keep.

Is your environment deleted after the run, such as a preview or a container? Then allow them all with
one line:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'docs/api-schema/shop.yaml' },
    },
    apiOptions: {
        cleanUp: true,
        generateTests: true,
        allowPermanent: true,
    },
});
```

It applies on the next test run, without generating again. So it can depend on where the tests run,
with a variable that you choose: `allowPermanent: process.env['PREVIEW'] === 'true'`.

You can set `allowPermanent` to `true` or `false` in three places. The most specific one wins:

| For          | Where                                                                |
| ------------ | -------------------------------------------------------------------- |
| Every API    | `apiOptions` in `playwright.config.ts`                               |
| One API      | Its entry under `api`, such as `payments: { allowPermanent: false }` |
| One endpoint | Its entry in [`test-data.ts`](#test-data)                            |

What can be deleted is still deleted.

## Refusal Statuses

The tests expect the usual statuses when a request must be refused. If your API answers with others,
list them in `refusals`:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'docs/api-schema/shop.yaml' },
    },
    apiOptions: {
        cleanUp: true,
        generateTests: true,
        refusals: { brokenValues: [400, 409] },
    },
});
```

| Kind           | The request                               | Without a setting                             |
| -------------- | ----------------------------------------- | --------------------------------------------- |
| `brokenValues` | Its body breaks a rule of the schema      | `400` or `422`                                |
| `noSignIn`     | Nobody is signed in                       | `401` or `403`                                |
| `unknownId`    | The record does not exist, or was deleted | `404`, or for a deleted record `404` or `410` |
- Generate again after changing it
- To set it for one API, put `refusals` in its entry under `api`. A kind that you leave out there
  follows `apiOptions`
- Your list replaces the usual statuses, and those that the schema declares. So list every status that
  is right
- Only `400` to `499` are allowed. An API that answers `200` to a refused request cannot be checked by
  its status. [Leave out those kinds](#excluding-tests). For GraphQL, the tests
  [read the errors](graphql.md#generated-tests) instead

## Excluding Tests

Every kind of test is written unless you turn it off. Give `generateTests` an object that says which:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'docs/api-schema/shop.yaml' },
        search: { schema: 'docs/api-schema/search.yaml', generateTests: { unknownId: false } },
    },
    apiOptions: {
        cleanUp: true,
        generateTests: { brokenValues: false },
    },
});
```

Here neither API gets tests with broken values, and `search` gets none with unknown identifiers either.

| Kind           | What its tests check                                                     |
| -------------- | ------------------------------------------------------------------------ |
| `brokenValues` | A body that breaks a rule of the schema is refused                       |
| `filters`      | A list [filtered](#filters) by a field gives only the records that match |
| `limits`       | Values at the limits of the schema are accepted                          |
| `noSignIn`     | A request without a sign-in is refused                                   |
| `permissions`  | Each identity can do what it may, and [nothing else](#permissions)       |
| `unknownId`    | A request for a record that does not exist is refused                    |
- The tests that each method works are always written
- Generate again after changing it. Tests of a kind that you turn off are deleted
- An API follows `apiOptions` for each kind that its own entry does not name
- To leave out single tests, list them under `skip` in [`test-data.ts`](#test-data)

## Permissions

In a project with [identities](authentication.md), say in `permissions` who may do what. Generate
again after you add identities, to get `permissions.spec.ts`.

```ts
// tests/api/example/test-data.ts
import type { TApiTestData } from 'pw-booty-strap/api';
// Also import the type of `test` from '../index.js'.

/** Your values, by endpoint. A skipped test says what to add. */
export const TEST_DATA: TApiTestData<'example', typeof test> = {
    '/parcels': {
        permissions: {
            list: ['admin', 'courier'],
            get: ['admin', 'courier'],
            post: ['admin'],
            delete: ['admin'],
        },
    },
};
```

- The actions are `list`, `get`, `post`, `put`, `patch` and `delete`. An endpoint that holds one thing
  has `get` instead of `list`
- Everybody you name must be allowed. Every other identity must be refused
- An action that you leave out is not tested. So leave out what everybody may do, such as reading a
  public catalogue
- `'shopper:own'` means only the records that they created. They are allowed theirs and refused
  somebody else's, and a list must leave out somebody else's. The endpoint needs a `POST`, and they
  must be allowed to use it

Your editor completes the names and actions, and the type checker checks them. That is why the type
has `typeof test`. Changes to `permissions` apply on the next test run, without generating again.

To be refused means `403`, or also `404` for one record, because many APIs do not tell that it exists.
Your [`refusals`](#refusal-statuses) for `unknownId` replace that `404`, and those for `noSignIn` the
`401` below.
After a refused change, the test reads the record again and checks that it did not change.

`401` means that the API does not know who they are. If your `permissions` for this API name them
anywhere and they can sign in to it, a `401` fails the test, because their sign-in did not work. For
others, such as a `guest`, `401` is a correct refusal too.

The CRUD tests already run as `defaultApiIdentity`. So the permission tests use it only for actions that
you leave it out of, where it must be refused. Adding `:own` to its name adds no tests.

Each identity signs in at most once, when a test first needs it. This works with tokens and with saved
browser logins. These tests have the tag `@security/auth`, and `@negative` when somebody is
refused. They never have `@no-changes`, because signing in may change something.

Some limits:
- A list in pages may not show a new record. Then the "leaves out somebody else's" test is skipped
- That test is not written for an endpoint under another, such as `/users/{id}/orders`, or when the
  listed items have no identifier
- An API that answers `401` where it means `403` fails for people that it knows
- Single fields, such as a price that only an administrator may see, are not tested

## Files

A test that has to upload a file makes a small one with [`sampleFile`](api-testing.md#files), so you
supply none. Its type is the one that the schema names, or else follows from the name of the field: a
`photo` is a PNG, and `csv` a CSV file. Anything else is a text file.

If your API needs another file, give it in [`test-data.ts`](#test-data):

```ts
// tests/api/example/test-data.ts
import { sampleFile, type TApiTestData } from 'pw-booty-strap/api';
// Also import the type of `test` from '../index.js'.

/** Your values, by endpoint. A skipped test says what to add. */
export const TEST_DATA: TApiTestData<'example', typeof test> = {
    '/products/{id}/photo': {
        put: () => ({ photo: sampleFile('image/jpeg') }),
    },
};
```

Forms have no tests of broken values.

## Skipped Tests

A test that cannot run is skipped, not failed. The reason in the report says what to add to
`test-data.ts`.
- **Changes that stay.** A `POST` to an endpoint without a `DELETE` is skipped, because what it creates
  cannot be deleted. Allow it with [`allowPermanent`](#throwaway-environments)
- **Values that are never invented.** A required reference to another record, such as `customerId`,
  and a text format that is not known, have no made-up value. Give them in
  [`test-data.ts`](#test-data), unless the schema has an `example` or allowed values.
  Until then the test is skipped, and the reason says which field it needs
- **XML.** Operations that only take or answer with XML are skipped, with a reason. When an operation
  offers JSON as well, the tests use JSON
- **Streams that change a record.** Tests read the [streams](api-testing.md#streams) of `GET`, and of
  `POST` to an endpoint. Any other operation that only answers with a stream is skipped, with a reason

## Better Tests from a Better Schema

A value comes from the schema's `example`, `default` or allowed values first, then from its format
and limits. So a good `example` makes a good test:

```yaml
postcode:
    type: string
    pattern: '^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$'
    example: M1 1AE
```

- Limits such as `minLength` and `maximum` give you a test that must be accepted and one that must be
  refused. A `pattern` gives you a refused one
- Names, emails and other texts get a unique ending, so parallel tests do not collide
- Only required fields are sent, or all of them when none is required
- Declare your error responses. When the schema declares only one of `400` and `422`, or of `401`
  and `403`, only that status passes, unless your config has [`refusals`](#refusal-statuses)

## Using the Values in Your Own Tests

Each endpoint's `data.ts` exports what its tests use, such as `newProduct` for a valid body and
`createProduct` for a record of your own. Both follow your `test-data.ts`. You can also import them
all from the API's `index.ts`.

```ts
// tests/product-price.spec.ts
import { expect, test } from './api/index.js';
import { createProduct } from './generated/api/shop/index.js';

test('a new product has a price', async ({ api }) => {
    const id = await createProduct({ api });

    const product = await api.shop.endpoint('/products').get(id);

    expect(product.price).toBeGreaterThan(0);
});
```

## Notes

- The tests change real data at the API's address: see the warning under
  [Setup](#setup)
- Do not edit the generated files. Each run writes them again, and deletes the test files of an
  endpoint that left the schema. Files of your own are left alone
- The number of tests grows with the rules in your schema. Each rule is checked up to three objects
  deep, for `POST` and for the change, so an object inside others adds tests to every endpoint that
  sends it. For a quick run, leave them out with `npx playwright test --grep-invert @validation`
- Exclude `tests/generated/` from your linter. The files do not follow your code style
- To leave one API out, set `generateTests: false` on it: `shop: { generateTests: false }`. You can also
  [leave out kinds of tests](#excluding-tests)
- These are tests of your APIs. For tests of your pages, see
  [Generated UI Tests](generated-ui-tests.md)
