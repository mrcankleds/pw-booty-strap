# Examples: Identities and API Tests

Who the example tests run as, the data they make and the tests of the three APIs.
[Back to the index](README.md).

These are whole files of the same [example project](examples.md), which describes the two sites and
shows the config, the page objects and the journeys.

## Identities and Test Data

An administrator has a token for each API, a customer signs in to the shop and a courier signs in to
the delivery site. The administrator and the customer are the defaults for the two sides of a test, so
most tests mention neither. The `product` and `parcel` fixtures give each test its own data, and
`cleanUp` in the config removes it afterwards. The shop's server creates the parcel of an order, so
`parcelOf` finds it and tracks it for clean-up. Each browser login is given its user as inputs, so a
saved login is never reused for somebody else. See [Authentication](authentication.md) and
[Cleaning Up](cleaning-up.md).

### `tests/identities.ts`

```ts
import { defineIdentities, oauth2, uiLogin } from 'pw-booty-strap/auth';
import { DELIVERY_URL, SHOP_URL } from '../env.js';
import { CourierLoginPage, LoginPage } from './pages/index.js';

// The shop's two APIs, the products and the reviews, accept the same token.
const SHOP_TOKEN = oauth2.clientCredentials({
    tokenUrl: `${SHOP_URL}/oauth/token`,
    clientId: 'shop-tests',
    clientSecret: () => process.env['SHOP_CLIENT_SECRET'] ?? 'demo-secret',
});

// Who the tests can run as. The fallbacks are the demo sites' credentials: with a real service,
// read secrets from the environment only, using `env('NAME')`.
export const IDENTITIES = defineIdentities(
    {
        // A machine-to-machine client that sets up data. It has a token for each API, under the API's
        // name, so neither service is sent the other's. Tokens are cached and shared by workers.
        admin: {
            credentials: {
                shop: SHOP_TOKEN,
                reviews: SHOP_TOKEN,
                delivery: oauth2.clientCredentials({
                    tokenUrl: `${DELIVERY_URL}/oauth/token`,
                    clientId: 'delivery-tests',
                    clientSecret: () =>
                        process.env['DELIVERY_CLIENT_SECRET'] ?? 'demo-delivery-secret',
                }),
            },
        },
        // A customer who signs in through the browser once; the saved session is then reused.
        shopper: {
            storageState: uiLogin(
                {
                    email: () => process.env['SHOPPER_EMAIL'] ?? 'sam@example.com',
                    password: () => process.env['SHOPPER_PASSWORD'] ?? 'demo-password',
                },
                async ({ page, email, password }) => {
                    const login = new LoginPage(page);
                    await page.goto(`${SHOP_URL}${login.path}`);
                    await login.signIn(email, password);
                    await page.waitForURL(`${SHOP_URL}/`);
                },
            ),
        },
        // A courier, who signs in to the delivery site instead of the shop.
        courier: {
            storageState: uiLogin(
                {
                    courierNumber: () => process.env['COURIER_NUMBER'] ?? 'C-204',
                    pin: () => process.env['COURIER_PIN'] ?? '4821',
                },
                async ({ page, courierNumber, pin }) => {
                    const login = new CourierLoginPage(page);
                    await login.goto();
                    await login.signIn(courierNumber, pin);
                    await page.waitForURL(`${DELIVERY_URL}/`);
                },
            ),
        },
        // Somebody who has not signed in.
        guest: {},
    },
    // Unless a test says otherwise, the APIs are called by the administrator, who may set up data,
    // and the browser belongs to the shopper.
    { defaultApiIdentity: 'admin', defaultUiIdentity: 'shopper' },
);
```

### `tests/fixtures.ts`

```ts
// The project's own `test`: the generated one, plus the data that tests need.

import { randomInt, randomUUID } from 'node:crypto';
import { expect, test as base } from './api/index.js';

interface IProduct {
    readonly id: number;
    readonly name: string;
}

interface IParcel {
    readonly id: number;
    readonly orderId: number;
}

interface IFixtures {
    readonly product: IProduct;
    readonly parcel: IParcel;
    readonly parcelOf: (orderId: number) => Promise<IParcel | undefined>;
}

export const test = base.extend<IFixtures>({
    // A product of the test's own, created through the API, so that tests can run in parallel and do
    // not depend on what is already in the shop. `cleanUp` in the config deletes it afterwards.
    product: async ({ apiAs }, use) => {
        const products = apiAs('admin').shop.endpoint('/products');
        const product = await products.post({
            name: `Test cup ${randomUUID().slice(0, 8)}`,
            price: 6.5,
            stock: 3,
        });

        await use(product);
    },

    // The same for the other service: a parcel that is ready to deliver.
    parcel: async ({ apiAs }, use) => {
        const parcels = apiAs('admin').delivery.endpoint('/parcels');
        // Far above the numbers that the shop gives to orders.
        const orderId = randomInt(1_000_000, 1_000_000_000);
        const parcel = await parcels.post({ orderId, postcode: 'M1 1AE' });

        await use(parcel);
    },

    // Finds the parcel of an order. The shop's server creates it, where no test can see that, so it
    // has to be named for clean-up. Use this in every test that places an order.
    parcelOf: async ({ api, cleanUp }, use) => {
        await use(async (orderId) => {
            const [parcel] = await api.delivery.endpoint('/parcels').filterBy({ orderId });
            if (parcel !== undefined) {
                cleanUp.track('delivery', '/parcels', parcel.id);
            }
            return parcel;
        });
    },
});

export { expect };
```

The project's own [tags](tags.md) are in one file, which the config, the specs and `page-data.ts`
import.

### `tests/tags.ts`

```ts
import { defineTags } from 'pw-booty-strap';

// The built-in tags, such as TAGS.run.smoke, plus those of this project. Generated tests can have them
// too: see pages/page-data.ts. To run a group: npx playwright test --grep @checkout
export const TAGS = defineTags({
    checkout: '@checkout',
});
```

## API Tests

The typed clients are generated from three schemas: OpenAPI 3 for the shop, Swagger 2.0 for the delivery
company, and [GraphQL](graphql.md) for the reviews of the shop. The first two declare `401`, `403`, `404` and `422`
responses, and the shop's API also has a `PATCH`. See [API Testing](api-testing.md).

### `tests/products-api.spec.ts`

```ts
// Testing the API itself, with the client generated from shop-api.yaml. Calls run as the
// administrator, the default identity for the API.

import { expect, test } from './fixtures.js';
import { TAGS } from './tags.js';

test('a product can be created, read, updated and deleted', { tag: [TAGS.layer.api] }, async ({
    api,
}) => {
    const products = api.shop.endpoint('/products');
    const details = { name: 'Milk jug', price: 11, stock: 2 };

    const { id } = await products.post(details);
    expect(await products.get(id)).toEqual({ ...details, id });

    await products.put(id, { ...details, price: 9 });
    expect(await products.get(id)).toEqual({ ...details, id, price: 9 });

    await products.delete(id);
    await expect(products.get(id)).rejects.toMatchObject({ status: 404 });
});

test('products can be found by name', { tag: [TAGS.layer.api] }, async ({ api }) => {
    const found = await api.shop.endpoint('/products').filterBy({ name: 'Kettle' });

    expect(found.map(({ price }) => price)).toEqual([30]);
});

test('everybody who watches the stock hears of a change', { tag: [TAGS.layer.api] }, async ({
    api,
    product,
}) => {
    // The stream sends the stock as it is, and then stays open for as long as the test reads it.
    const updates = api.shop.endpoint('/stock/updates').get.stream();
    const soldOut = updates.find(({ data }) => data.productId === product.id && data.stock === 0);

    await api.shop.endpoint('/products').patch(product.id, { stock: 0 });

    expect((await soldOut).data).toEqual({ productId: product.id, stock: 0 });
});

test('creating a product answers 201', { tag: [TAGS.layer.api] }, async ({ api }) => {
    // Call the operation itself when a test needs the status or the headers.
    const { response } = await api.shop.createProduct({
        body: { name: 'Sugar bowl', price: 7, stock: 1 },
    });

    expect(response.status).toBe(201);
});

test('a name of only spaces is refused', { tag: [TAGS.layer.api] }, async ({ api }) => {
    // The schema cannot say this, so no generated test covers it. Those in tests/generated do cover
    // every rule that the schema has.
    const create = api.shop.createProduct({ body: { name: '   ', price: 1, stock: 1 } });

    await expect(create).rejects.toMatchObject({ status: 422 });
});
```

### `tests/parcels-api.spec.ts`

```ts
// Testing the second API, with the client generated from delivery-api.yaml.

import { DELIVERY_URL } from '../env.js';
import { expect, test } from './fixtures.js';
import { TAGS } from './tags.js';

test('a parcel can be found by its order number', { tag: [TAGS.layer.api] }, async ({
    api,
    parcel,
}) => {
    const found = await api.delivery.endpoint('/parcels').filterBy({ orderId: parcel.orderId });

    expect(found).toEqual([parcel]);
});

test('each service accepts only its own token', { tag: [TAGS.layer.api] }, async ({
    auth,
    request,
}) => {
    const statusWith = async (api: 'shop' | 'delivery'): Promise<number> => {
        const headers = { authorization: await auth.header(api) };
        return (await request.get(`${DELIVERY_URL}/api/parcels`, { headers })).status();
    };

    expect(await statusWith('delivery')).toBe(200);
    expect(await statusWith('shop')).toBe(401);
});
```

### `tests/reviews-api.spec.ts`

```ts
// Tests of a GraphQL API: ask for the fields that you need, and the answer has just those.

import { GraphqlError } from 'pw-booty-strap/api';
import { expect, test } from './fixtures.js';
import { TAGS } from './tags.js';

test.describe('Reviews API', { tag: [TAGS.layer.api] }, () => {
    test('a shopper can review a product', async ({ api, apiAs }) => {
        const [mug] = await api.reviews.query.products({ id: true, name: true });

        const review = await apiAs('shopper').reviews.mutation.createReview(
            { input: { productId: mug?.id ?? '', rating: 5, text: 'Survived the dishwasher' } },
            { id: true, rating: true, product: { name: true } },
        );
        await api.reviews.mutation.deleteReview({ id: review.id });

        expect(review).toMatchObject({ rating: 5, product: { name: mug?.name } });
    });

    test('a price can be in another currency', async ({ api }) => {
        const inPounds = await api.reviews.query.products({ price: true });

        // The arguments of a field inside the selection go under `$`.
        const inEuros = await api.reviews.query.products({ price: { $: { currency: 'EUR' } } });

        expect(inEuros[0]?.price).toBeGreaterThan(inPounds[0]?.price ?? Infinity);
    });

    test('a search finds products and reviews', async ({ api }) => {
        const found = await api.reviews.query.search(
            { text: 'mug' },
            // What to ask for depends on what was found.
            { $on: { Product: { name: true }, Review: { text: true } } },
        );

        expect(found).toContainEqual({ __typename: 'Product', name: 'Mug' });
        expect(found).toContainEqual({ __typename: 'Review', text: 'A good mug, but small' });
    });

    test('the second page starts where the first one ends', async ({ api }) => {
        const page = { edges: { node: { id: true } }, pageInfo: { endCursor: true } } as const;
        const first = await api.reviews.query.reviews({ first: 1 }, page);

        const second = await api.reviews.query.reviews(
            { first: 1, after: first.pageInfo.endCursor },
            page,
        );

        expect(second.edges).toHaveLength(1);
        expect(second.edges).not.toEqual(first.edges);
    });

    test('a shopper cannot delete a review', { tag: [TAGS.security.auth] }, async ({ apiAs }) => {
        const refused = apiAs('shopper').reviews.mutation.deleteReview({ id: '1' });

        await expect(refused).rejects.toBeInstanceOf(GraphqlError);
        await expect(refused).rejects.toMatchObject({ errors: [{ code: 'FORBIDDEN' }] });
    });
});
```

## Permissions

Who may do what comes from your `test-data.ts`, one file for each API. `generate-api` writes
permission tests from it.

### `tests/api/shop/test-data.ts`

```ts
// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// The generated tests of the shop API use these values instead of those from its schema.
import type { TApiTestData } from 'pw-booty-strap/api';
import type { test } from '../index.js';

/** Your values, by endpoint. A skipped test says what to add. */
export const TEST_DATA: TApiTestData<'shop', typeof test> = {
    '/products': {
        // Everybody may see the products, so nothing is said about `list` and `get`.
        permissions: { post: ['admin'], put: ['admin'], patch: ['admin'], delete: ['admin'] },
    },
    '/products/{id}/photo': { permissions: { put: ['admin'] } },
};
```

### `tests/api/delivery/test-data.ts`

```ts
// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// The generated tests of the delivery API use these values instead of those from its schema.
import { uniqueNumber, type TApiTestData } from 'pw-booty-strap/api';
import type { test } from '../index.js';

/** Your values, by endpoint. A skipped test says what to add. */
export const TEST_DATA: TApiTestData<'delivery', typeof test> = {
    '/parcels': {
        // A parcel belongs to an order of the shop. The delivery site accepts any order number.
        post: () => ({ orderId: uniqueNumber() }),
        permissions: {
            list: ['admin', 'courier'],
            get: ['admin', 'courier'],
            post: ['admin'],
            delete: ['admin'],
        },
    },
    '/parcels/{id}/proof': { permissions: { get: ['admin', 'courier'], put: ['admin'] } },
};
```

This part of `tests/generated/api/delivery/parcels/permissions.spec.ts` checks that nobody else can
delete a parcel:

```ts
for (const person of DATA.refused('/parcels', 'delete')) {
    test(`DELETE /parcels/{id} as ${person.title} is refused`, { tag: [TAGS.crud.delete, TAGS.check.negative] }, async ({ api, apiAs }) => {
        const parcels = api.delivery.endpoint('/parcels');
        const theirs = apiAs(person.name).delivery.endpoint('/parcels');
        const id = parcel.id();
        const original = await parcels.get(id);

        const { status } = await theirs.delete.raw(id, person.options);

        expect(person.refusals, person.hint).toContain(status);
        expect(await parcels.get(id)).toMatchObject(pick(original, 'orderId', 'postcode'));
    });
}
```

See [Generated API Tests](generated-tests.md) for what each generated test checks, and
[Examples](examples.md#generated-tests) for the list of generated files.

### `tests/api/reviews/test-data.ts`

```ts
// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// The generated tests of the reviews API use these values instead of those from its schema.
import type { IGraphqlTestData } from 'pw-booty-strap/api';
import type { test } from '../index.js';

/** Your values, by query and mutation. A skipped test says what to add. */
export const TEST_DATA: IGraphqlTestData<'reviews', typeof test> = {
    mutation: {
        // The schema does not say which mutation deletes what this one creates, so this does.
        createReview: {
            permissions: ['admin', 'shopper'],
            undo: async ({ api, id }) => api.reviews.mutation.deleteReview({ id }),
        },
        deleteReview: {
            permissions: ['admin'],
            // Each test deletes a review of its own. One that was refused leaves it for `after`.
            args: async ({ api, after }) => {
                const [product] = await api.reviews.query.products({ id: true });
                const { id } = await api.reviews.mutation.createReview(
                    { input: { productId: product?.id ?? '', rating: 3, text: 'To be deleted' } },
                    { id: true },
                );
                after(async () => api.reviews.mutation.deleteReview.raw({ id }));
                return { id };
            },
            undo: false,
        },
    },
};
```
