# Examples

Using `pw-booty-strap` as a consumer: the imports are the ones your own project would use.
The tests run offline against two small demo sites in [server/](server): a shop, and the company that
delivers its parcels. Each has its own address, API and sign-in.

## Running the Examples

From the repository root, with Node.js 22.18 or newer and Chromium installed
(`npx playwright install chromium`):

```sh
bun install
bun run test:examples
```

This builds the package, generates typed clients from [shop-api.yaml](shop-api.yaml),
[delivery-api.yaml](delivery-api.yaml) and [reviews-api.graphql](reviews-api.graphql) into `tests/api/`, writes the generated tests into
`tests/generated/`, and runs the specs. `generate-api` writes the API tests and `generate-ui` the
UI tests.

The typed clients in `tests/api/` are not in Git: they are written before the suite runs. The
generated tests in `tests/generated/` are in Git, and so are `auth.ts` and `test-data.ts` of each API.

## Files by Topic

| To see                                 | Open                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Both sites and all APIs in one config  | [playwright.config.ts](playwright.config.ts)                                                                     |
| A customer buying something            | [tests/checkout.spec.ts](tests/checkout.spec.ts)                                                                 |
| A journey that crosses both services   | [tests/checkout.spec.ts](tests/checkout.spec.ts)                                                                 |
| Testing the second site                | [tests/delivery.spec.ts](tests/delivery.spec.ts)                                                                 |
| Searching, errors and mocked responses | [tests/catalogue.spec.ts](tests/catalogue.spec.ts)                                                               |
| Testing the APIs themselves            | [tests/products-api.spec.ts](tests/products-api.spec.ts), [tests/parcels-api.spec.ts](tests/parcels-api.spec.ts) |
| Testing a GraphQL API                  | [tests/reviews-api.spec.ts](tests/reviews-api.spec.ts)                                                           |
| Page Objects                           | [tests/pages/](tests/pages)                                                                                      |
| A page linked to its API endpoint      | [tests/pages/CataloguePage.ts](tests/pages/CataloguePage.ts)                                                     |
| Adding a locator of your own to a page | [tests/pages/CheckoutPage.ts](tests/pages/CheckoutPage.ts)                                                       |
| Test data that cleans up after itself  | [tests/fixtures.ts](tests/fixtures.ts)                                                                           |
| The project's own tags                 | [tests/tags.ts](tests/tags.ts)                                                                                   |
| Settings for the generated UI tests    | [tests/pages/page-data.ts](tests/pages/page-data.ts)                                                             |
| Signing in, by token or through the UI | [tests/identities.ts](tests/identities.ts)                                                                       |
| A user with a separate token per API   | [tests/identities.ts](tests/identities.ts)                                                                       |
| Running against another environment    | [env.ts](env.ts)                                                                                                 |
| Tests written for you                  | [tests/generated/](tests/generated)                                                                              |
| Permissions                            | [tests/api/delivery/test-data.ts](tests/api/delivery/test-data.ts)                                               |

## Calling the APIs

Each schema declares its service's endpoints, and each endpoint gets the methods that the schema gives
it. Tests reach them in two ways:
- **From a page.** `CataloguePage` names its endpoint, so `shop.api.filterBy({ stock: 0 })` finds
  the sold out products, and `shop.api.post(...)` adds a product before the page is opened
- **Without a page.** `api.shop.endpoint('/products')` has the same `get`, `post`, `put`, `patch`, `delete`
  and `filterBy`, and `api.delivery` works the same. The `product` fixture uses it to create a product;
  `cleanUp` in the config removes it afterwards

The shop also takes a photo of each product, and streams changes to its stock. The delivery company has an
older API, whose schema is Swagger 2.0, with a form that proves a delivery. The generated tests upload
made-up files, so none have to be supplied.

What customers think of the products is a GraphQL API at the shop's `/graphql`, called with
`api.reviews.query` and `api.reviews.mutation`.

The first two schemas declare `401`, `403`, `404` and `422` responses, and the shop's also has a `PATCH`. The shop's
server creates the parcel of each order, so the `parcelOf` fixture finds it and tracks it for clean-up.
`tests/generated/` holds tests for each method and for what it refuses, written from the schemas; see
[Generated API Tests](../docs/generated-tests.md). Tests of the page objects are in
`tests/generated/ui/`; see [Generated UI Tests](../docs/generated-ui-tests.md).

See [Endpoints](../docs/api-testing.md#endpoints) for the full guide.

## Using Them in Your Own Project

Create a project with `npx pw-booty-strap my-tests --pom --api --auth --install` (see
[Get Started](../docs/getting-started.md#create-a-project)). Then copy the files you need, point
`env.ts` and `webServer` in `playwright.config.ts` at your application, and replace the schemas and
identities with yours. The credentials here only work with the demo sites.

The same code is published in two guides, [Examples](../docs/examples.md) and
[Identities and API Tests](../docs/examples-api.md), which `bun test` keeps identical to these files. The guides
explain each feature in full: [documentation index](../docs/README.md).
