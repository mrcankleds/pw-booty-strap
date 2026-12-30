# GraphQL

Call a GraphQL API with typed queries, and have tests written from its schema.
[Back to the index](README.md).

**On this page:** [Quick Start](#quick-start) · [Schemas from an Address](#schemas-from-an-address) ·
[Asking for Fields](#asking-for-fields) · [Unions and Interfaces](#unions-and-interfaces) ·
[Pages of a List](#pages-of-a-list) · [Errors](#errors) · [Text Queries](#text-queries) ·
[Sign-In](#sign-in) · [Generated Tests](#generated-tests) · [Limits](#limits)

## Quick Start

You need [API testing](api-testing.md) in your project, and one more package:

```sh
npm install --save-dev graphql
```

1. **Save the schema as a file.** Backend projects usually have one, such as `schema.graphql`
2. **Name it in the config**, with the address of the API:

   ```ts
   // playwright.config.ts
   import { defineConfig } from 'pw-booty-strap';

   export default defineConfig({
       testDir: './tests',
       api: {
           reviews: {
               schema: 'docs/api-schema/reviews.graphql',
               baseUrl: 'http://localhost:3000/graphql',
           },
       },
   });
   ```

3. **Run `npx pw-booty-strap generate-api`**, and write a test:

   ```ts
   // tests/reviews.spec.ts
   import { expect, test } from './api/index.js';

   test('the shop sells mugs', async ({ api }) => {
       const products = await api.reviews.query.products({ id: true, name: true });

       expect(products.map(({ name }) => name)).toContain('Mug');
   });
   ```

Each query is a method of `query`, and each mutation one of `mutation`. Your editor completes their
names, arguments and fields. A project can have GraphQL and OpenAPI APIs side by side.

A schema in several files is a list: `schema: ['schema/products.graphql', 'schema/reviews.graphql']`.

## Schemas from an Address

If your API tells its schema to anybody who asks, give its address instead of a file. An address that
ends in `/graphql` is asked for its schema, which is saved as a
[snapshot](api-testing.md#schema-urls-and-offline-runs):

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        reviews: { schema: 'http://localhost:3000/graphql' },
        // Any other address needs `type`.
        search: { schema: 'http://localhost:4000/query', type: 'graphql' },
    },
});
```

- Requests go to that address too, unless you set `baseUrl`
- **Many live APIs hide their schema.** `generate-api` then tells you to use a file. Often a development
  server does show it
- When the schema needs a sign-in, use [`{ url, identity }`](api-testing.md#schemas-behind-a-sign-in)

## Asking for Fields

A call takes the arguments first, then the fields that you want. The answer has just those fields, also
for TypeScript:

```ts
const review = await api.reviews.query.review({ id: '1' }, { text: true, product: { name: true } });
// { text: string; product: { name: string } | null } | null
```

- `true` asks for a simple field. An object asks for the fields of what is inside
- Leave out the arguments when the query has none, and the fields when it gives a simple value, as in
  `api.reviews.mutation.deleteReview({ id: '1' })`. When all arguments are optional, pass `{}`
- The arguments of a field inside go under `$`:

```ts
const products = await api.reviews.query.products({
    name: true,
    price: { $: { currency: 'EUR' } },
});
```

A [page object](api-testing.md#endpoints-on-pages) with `api: 'reviews'` has the same calls, as
`this.api.query` and `this.api.mutation`.

## Unions and Interfaces

When a query can give things of several types, say under `$on` what you want from each. `__typename`
then tells them apart:

```ts
const found = await api.reviews.query.search(
    { text: 'mug' },
    { $on: { Product: { name: true }, Review: { text: true } } },
);

for (const item of found) {
    console.log(item.__typename === 'Product' ? item.name : item.text);
}
```

Fields that every member of an interface has can be beside `$on`. Two members may have a field of the
same name with different types: each answer has its own.

## Pages of a List

Pass the end of one page to the next call. Use `as const` when you keep the fields in a variable:

```ts
const fields = { edges: { node: { id: true } }, pageInfo: { endCursor: true } } as const;

const first = await api.reviews.query.reviews({ first: 10 }, fields);
const second = await api.reviews.query.reviews(
    { first: 10, after: first.pageInfo.endCursor },
    fields,
);
```

## Errors

GraphQL often answers with status `200` when something went wrong too. So a call fails with a
`GraphqlError` when the answer has any error, even if it has data as well:

```ts
import { GraphqlError } from 'pw-booty-strap/api';

const refused = api.reviews.mutation.deleteReview({ id: '1' });

await expect(refused).rejects.toBeInstanceOf(GraphqlError);
await expect(refused).rejects.toMatchObject({ errors: [{ code: 'FORBIDDEN' }] });
```

- It has `errors`, `data`, `status` and `operationId`, the name of the query. Each error has a `message`,
  `code`, `path` and `extensions`. The `code` is `undefined` when the server sends none
- Its message shows only the codes, because the rest can quote what you sent. To see it all, set
  [`includeErrorBody: true`](api-testing.md#response-bodies-in-messages)
- To look at a refused answer without a `try`, use `raw`. It never fails for an error, and takes values
  of the wrong type:

```ts
const answer = await api.reviews.query.review.raw({ id: { wrong: true } }, { id: true });

expect(answer.errors).toHaveLength(1);
```

## Text Queries

`send` takes any query, such as one copied from your application. Its answer has no types:

```ts
const answer = await api.reviews.send('query ($id: ID!) { review(id: $id) { text } }', {
    variables: { id: '1' },
});

expect(answer.errors).toEqual([]);
expect(answer.data?.['review']).toEqual({ text: 'Keeps the tea warm' });
```

## Sign-In

A GraphQL schema does not say how to sign in. When there is a token, it is sent as
`Authorization: Bearer …`. It comes from the [identity](authentication.md#api-integration) of the test, or
from an environment variable, such as `REVIEWS_TOKEN`. Change that in `tests/api/reviews/auth.ts`, which is
yours.
- Without a token, the request is sent all the same, with the cookies of the test
- An answer with status `401` gets a new token and one more try. An error in an answer with status `200`
  does not
- For another header, set Playwright's `extraHTTPHeaders`
- `raw` and `send` can go as nobody: `api.reviews.send('{ products { id } }', { anonymous: true })`

## Generated Tests

With [`generateTests` and `cleanUp`](generated-tests.md#setup), `generate-api` writes tests for every query
and mutation, to `tests/generated/api/reviews/`:

| Test                                 | Written for               | Leave out with        |
| ------------------------------------ | ------------------------- | --------------------- |
| It is answered without errors        | Every query and mutation  | `skip`                |
| It refuses arguments of a wrong type | Those that take arguments | `brokenValues: false` |
| Each identity can do what it may     | Those with `permissions`  | `permissions: false`  |
| Somebody without a sign-in cannot    | Those with `permissions`  | `noSignIn: false`     |

They read the errors in the answer, not only the status. Those that are deprecated get no tests.

**Mutations are skipped until you say how to take them back.** A schema does not tell which mutation
deletes what another one creates. Say it once, in `test-data.ts`:

```ts
// tests/api/reviews/test-data.ts
import type { IGraphqlTestData } from 'pw-booty-strap/api';
// Also import the type of `test` from '../index.js'.

/** Your values, by query and mutation. A skipped test says what to add. */
export const TEST_DATA: IGraphqlTestData<'reviews', typeof test> = {
    query: {
        review: { args: { id: '1' } },
    },
    mutation: {
        createReview: {
            permissions: ['admin', 'shopper'],
            undo: async ({ api, id }) => api.reviews.mutation.deleteReview({ id }),
        },
    },
};
```

| Setting          | Meaning                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `args`           | Arguments, or a function that makes them. They go over those made up from the schema              |
| `undo`           | Takes back what a mutation did. `id` is that of the answer. `false` when there is nothing to undo |
| `permissions`    | Who may use it. Everybody else has to be refused                                                  |
| `allowPermanent` | `true` runs a mutation that nothing takes back                                                    |
| `tags`, `skip`   | As for [other APIs](generated-tests.md#test-data)                                                 |
- For a query, an argument such as `id` or `productId` is looked up through a query that lists such things.
  When there is none, the test is skipped, and says what to add
- For a mutation, that is only done for what a new thing belongs to, such as the `productId` of
  `createReview`. The tests never choose what to change or delete among what was there already
- For a mutation that changes or deletes, let `args` make what it needs. Its `after` runs when the test ends:

```ts
// tests/api/reviews/test-data.ts
import type { IGraphqlTestData } from 'pw-booty-strap/api';
// Also import the type of `test` from '../index.js'.

/** Your values, by query and mutation. A skipped test says what to add. */
export const TEST_DATA: IGraphqlTestData<'reviews', typeof test> = {
    mutation: {
        deleteReview: {
            permissions: ['admin'],
            args: async ({ api, after }) => {
                const { id } = await api.reviews.mutation.createReview(
                    { input: { productId: '1', rating: 3, text: 'To be deleted' } },
                    { id: true },
                );
                // A test in which it is refused leaves the review.
                after(async () => api.reviews.mutation.deleteReview.raw({ id }));
                return { id };
            },
            undo: false,
        },
    },
};
```

- `refusals` and the kinds `filters`, `limits` and `unknownId` do not apply to GraphQL

## Limits

- [`cleanUp`](cleaning-up.md) does not see what a mutation creates. In your own tests, delete it yourself
- Subscriptions are left out
- A scalar of your own, such as `Money`, is `unknown`. Usual names are known, such as `DateTime`, `UUID`
  and `BigInt`
- Answers are typed, but not checked against the schema while the test runs. The server does that
- [`mock.operation`](api-testing.md#mocking-in-page-tests) needs an OpenAPI document. Use Playwright's
  `page.route` instead
- An input that takes exactly one of its fields (`@oneOf`) is typed like that only from a file. From an
  address, all of its fields look optional
- To ask for the same field twice with other arguments, make two calls, or use `send`
