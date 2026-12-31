# Examples

A test project for an online shop and the company that delivers its parcels: two sites, three APIs and
a journey that crosses them. [Back to the index](README.md).

This page shows the setup, the page objects and the journeys.
[Identities and API Tests](examples-api.md) shows who the tests run as, their data and the API tests.

**On this page:** [Using Them in Your Project](#using-them-in-your-project) ·
[Configuration](#configuration) · [Page Objects](#page-objects) · [User Journeys](#user-journeys) ·
[Generated Tests](#generated-tests)

These are the files of the [examples folder](https://github.com/mrcankleds/pw-booty-strap/tree/main/examples), which is type-checked and run as part of this
project's checks. The two sites they test are demos in the folder's `server/`; the tests are laid out as yours would be.

## Using Them in Your Project

First create a project:

```sh
npx pw-booty-strap my-tests --pom --api --auth --install
```

Then copy what you need, and replace the demo sites with your own: their addresses in `env.ts`
(or set `SHOP_URL` and `DELIVERY_URL`), their schemas and their identities. With one site and one API,
leave out everything about the delivery company.

```sh
npx pw-booty-strap generate   # writes the typed clients, the API tests and the UI tests
npx playwright test
```

## Configuration

One config file for Playwright and the typed clients. The addresses are in a file of their own, so
the same tests run locally or against a deployed environment.

### `env.ts`

```ts
import { defineEnv } from 'pw-booty-strap';

// The two demo sites and the browsers used to test them.
export const ENV = defineEnv({
    SHOP_URL: 'http://127.0.0.1:4173',
    DELIVERY_URL: 'http://127.0.0.1:4174',
    BROWSERS: {
        default: ['chromium'],
        mobile: ['iPhone 15', 'Pixel 7'],
        all: ['chromium', 'firefox', 'webkit', 'iPhone 15'],
    },
});
export const { SHOP_URL, DELIVERY_URL } = ENV;
```

### `playwright.config.ts`

```ts
import { defineConfig } from 'pw-booty-strap';
import { DELIVERY_URL, ENV, SHOP_URL } from './env.js';

const CI = Boolean(process.env['CI']);

// The demo sites. Replace them with the commands that start your own applications. A site whose
// address is set in the environment is already running, so nothing is started for it.
const SERVERS = [
    ...(process.env['SHOP_URL'] === undefined ? [{ name: 'shop', url: SHOP_URL }] : []),
    ...(process.env['DELIVERY_URL'] === undefined ? [{ name: 'delivery', url: DELIVERY_URL }] : []),
];

export default defineConfig({
    testDir: './tests',
    fullyParallel: true,
    forbidOnly: CI,
    retries: CI ? 2 : 0,
    // Traces and HTML reports can store tokens, so both stay off when a suite signs in.
    reporter: 'list',
    // The shop is the main site. Pages of the delivery site give their full address.
    use: { baseURL: SHOP_URL, trace: 'off', screenshot: 'only-on-failure' },
    webServer: SERVERS.map(({ name, url }) => ({
        name,
        command: `node server/${name}/server.ts`,
        url: `${url}/login`,
        reuseExistingServer: !CI,
    })),
    browsers: ENV.BROWSERS,

    // The APIs under test: `generate-api` creates a typed client for each, and tests call them as
    // `api.shop`, `api.delivery` and `api.reviews`, which is a GraphQL API. Run it after changing this
    // or a schema.
    api: {
        shop: { schema: 'shop-api.yaml', baseUrl: `${SHOP_URL}/api` },
        delivery: { schema: 'delivery-api.yaml', baseUrl: `${DELIVERY_URL}/api` },
        reviews: { schema: 'reviews-api.graphql', baseUrl: `${SHOP_URL}/graphql` },
    },
    apiOptions: {
        identities: 'tests/identities.ts',
        // Whatever a test creates is deleted when it ends, as whoever created it.
        cleanUp: true,
        // `generate-api` also writes tests for every endpoint, to tests/generated/api.
        generateTests: true,
    },
    // `generate-ui` writes tests for each page object, to tests/generated/ui.
    ui: { pages: 'tests/pages/index.ts', fixtures: 'tests/fixtures.ts' },
});
```

## Page Objects

One class per page, built from the ready-made [components](components.md). Pages of the shop have a
relative `path`; pages of the delivery site give their full address. See
[Page Objects](page-objects.md).

`BasketDialog` is a ready-made dialog with a check of its own. No type is imported for it: see
[Types Without Importing Them](components.md#types-without-importing-them).

### `tests/pages/CataloguePage.ts`

```ts
import type { Locator } from '@playwright/test';
import { Alert, Table, button, definePage, textInput } from 'pw-booty-strap/pom';
import { BasketDialog } from './BasketDialog.js';

export class CataloguePage extends definePage({
    path: '/',
    // The page's own data: `api` has the methods that the schema declares for this endpoint.
    api: 'shop',
    endpoint: '/products',
    // What is on the page, grouped the way you would describe it to someone.
    sections: {
        header: {
            greeting: (root) => root.getByTestId('greeting'),
            basketButton: button(/^Basket/),
        },
        catalogue: {
            search: textInput('Search products'),
            products: (root) =>
                new Table(root.getByRole('table', { name: 'Products' }), {
                    columns: { name: 'Name', price: 'Price', stock: 'Stock' },
                }),
            noMatches: (root) => root.getByText('No products match your search.'),
            loadError: (root) =>
                new Alert(root.getByRole('alert'), { elements: { retry: button('Try again') } }),
        },
        // A section can also be one component, here with a check of its own.
        basket: (root) => new BasketDialog(root.getByRole('dialog', { name: 'Basket' })),
    },
}) {
    // Describe things the way a person would ("the Add button for the Mug"), in one place.
    public addButton(product: string): Locator {
        return this.catalogue.products.locators.rows
            .filter({ has: this.page.getByRole('cell', { name: product, exact: true }) })
            .getByRole('button', { name: 'Add to basket' });
    }

    public async addToBasket(product: string): Promise<void> {
        await this.addButton(product).click();
    }
}
```

### `tests/pages/BasketDialog.ts`

```ts
import type { Locator } from '@playwright/test';
import { Dialog, link } from 'pw-booty-strap/pom';

// What is in the basket, written once. The class below takes its types from it.
const BASKET = {
    closeButton: 'Close',
    elements: {
        lines: (dialog: Locator) => dialog.getByRole('listitem'),
        total: (dialog: Locator) => dialog.getByTestId('total'),
        checkout: link('Checkout'),
    },
};

/** A ready-made component with a check of its own. */
export class BasketDialog extends Dialog<typeof BASKET> {
    public constructor(root: Locator) {
        super(root, BASKET);
    }

    public async expectLine(product: string, quantity: number): Promise<void> {
        await this.elements.lines.expectText(`${product} * ${quantity}`);
    }
}
```

### `tests/pages/CheckoutPage.ts`

```ts
import type { Locator } from '@playwright/test';
import { Alert, Select, TextField, button, definePage } from 'pw-booty-strap/pom';

export class CheckoutPage extends definePage({
    path: '/checkout',
    sections: {
        form: {
            postcode: (root) =>
                new TextField(root.getByTestId('postcode-field'), {
                    error: (field) => field.getByRole('alert'),
                }),
            delivery: (root) =>
                new Select(root.getByLabel('Delivery'), {
                    options: { standard: 'Standard (free)', nextDay: 'Next day (£4.95)' },
                }),
            total: (root) => root.getByTestId('total'),
            placeOrder: button('Place order'),
        },
        confirmation: (root) => new Alert(root.getByRole('status')),
    },
}) {
    // Add a locator of your own beside the sections: here, one part of a ready-made component.
    public readonly orderNumber: Locator = this.confirmation.root.getByTestId('order-number');

    /** The number of the order that was just placed. Waits until the order is confirmed. */
    public async orderId(): Promise<number> {
        return Number(await this.orderNumber.textContent());
    }
}
```

### `tests/pages/LoginPage.ts`

```ts
import { Alert, button, definePage, textInput } from 'pw-booty-strap/pom';

export class LoginPage extends definePage({
    path: '/login',
    sections: {
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            submit: button('Sign in'),
            error: (root) => new Alert(root.getByRole('alert')),
        },
    },
}) {
    public async signIn(email: string, password: string): Promise<void> {
        await this.form.email.fill(email);
        await this.form.password.fill(password);
        await this.form.submit.click();
    }
}
```

### `tests/pages/ParcelsPage.ts`

```ts
import type { Locator } from '@playwright/test';
import { Alert, Table, definePage } from 'pw-booty-strap/pom';
import { DELIVERY_URL } from '../../env.js';

export class ParcelsPage extends definePage({
    path: `${DELIVERY_URL}/`,
    // The delivery company's API, not the shop's.
    api: 'delivery',
    endpoint: '/parcels',
    sections: {
        list: (root) =>
            new Table(root.getByRole('table', { name: 'Parcels' }), {
                columns: { order: 'Order', postcode: 'Postcode', status: 'Status' },
            }),
        messages: {
            loadError: (root) => new Alert(root.getByRole('alert')),
            noParcels: (root) => root.getByText('There are no parcels to deliver.'),
        },
    },
}) {
    // A locator that depends on the test's data is a method.
    public parcel(orderId: number): Locator {
        return this.list.locators.rows.filter({
            has: this.page.getByRole('cell', { name: `#${orderId}`, exact: true }),
        });
    }

    public async markDelivered(orderId: number): Promise<void> {
        await this.parcel(orderId).getByRole('button', { name: 'Mark as delivered' }).click();
    }
}
```

### `tests/pages/CourierLoginPage.ts`

```ts
import { button, definePage, textInput } from 'pw-booty-strap/pom';
import { DELIVERY_URL } from '../../env.js';

export class CourierLoginPage extends definePage({
    // A page of the second site: a full address, because `baseURL` is the shop's.
    path: `${DELIVERY_URL}/login`,
    sections: {
        form: {
            courier: textInput('Courier number'),
            pin: textInput('PIN'),
            submit: button('Start shift'),
        },
    },
}) {
    public async signIn(courier: string, pin: string): Promise<void> {
        await this.form.courier.fill(courier);
        await this.form.pin.fill(pin);
        await this.form.submit.click();
    }
}
```

`page-data.ts` holds what the [generated UI tests](generated-ui-tests.md) cannot know about these
pages, such as which parts appear only later.

### `tests/pages/page-data.ts`

```ts
// What the generated UI tests cannot know about your pages. It is written once, and is yours to edit.
// Changes count at once. Run `pw-booty-strap generate-ui` again after adding a page object or changing its API.

import type { TPageData } from 'pw-booty-strap/pom';
import type { test } from '../fixtures.js';
import { TAGS } from '../tags.js';
import type * as pages from './index.js';

/**
 * Settings for each page object, all optional: which parts are hidden at first, who opens the page,
 * where its data comes from, which tests to skip, and more. Your editor lists every setting with what it
 * does, and completes the names of pages and parts. They are also in the guide:
 * https://mrcankleds.github.io/pw-booty-strap/docs/generated-ui-tests#your-settings
 */
export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    CataloguePage: {
        hiddenAtFirst: ['catalogue.noMatches', 'catalogue.loadError', 'basket'],
        whenApiFails: 'catalogue.loadError',
        whenEmpty: 'catalogue.noMatches',
    },
    CheckoutPage: {
        // Runs its generated tests together with your own of the same area.
        tags: [TAGS.checkout],
        hiddenAtFirst: ['confirmation'],
        // The shop sends everybody else to its login page, and a generated test checks that.
        needsSignIn: true,
        // Sends the form while it is empty, to see that it says what is missing.
        form: { submit: 'form.placeOrder', required: ['form.postcode'] },
    },
    CourierLoginPage: {
        form: { submit: 'form.submit', required: ['form.courier', 'form.pin'] },
    },
    LoginPage: {
        hiddenAtFirst: ['form.error'],
        form: { submit: 'form.submit', required: ['form.email', 'form.password'] },
    },
    // Couriers have their own site, which sends everybody else to its login page.
    ParcelsPage: {
        identity: { ui: 'courier' },
        needsSignIn: true,
        hiddenAtFirst: ['messages.loadError', 'messages.noParcels'],
        whenApiFails: 'messages.loadError',
        whenEmpty: 'messages.noParcels',
        // A parcel has no name to look for, so say how a person would find it.
        findRecord: (page, { orderId }) => page.parcel(orderId),
    },
};
```

## User Journeys

Behaviour a customer or a courier would notice, including what happens when things go wrong.

### `tests/checkout.spec.ts`

```ts
import { expect, test } from './fixtures.js';
import { CataloguePage, CheckoutPage } from './pages/index.js';
import { TAGS } from './tags.js';

/** Reads its parameter's type from the page, so no type needs importing. */
async function checkOut(basket: CataloguePage['basket'], total: string): Promise<void> {
    await basket.elements.total.expectText(`Total: ${total}`);
    await basket.elements.checkout.click();
}

test('a customer buys two of a product with next day delivery', {
    tag: [TAGS.layer.e2e, TAGS.checkout],
}, async ({ web, product, parcelOf }) => {
    const shop = await web.open(CataloguePage);
    await shop.addToBasket(product.name);
    await shop.addToBasket(product.name);

    await test.step('review the basket', async () => {
        await shop.header.basketButton.click();
        await shop.basket.expectLine(product.name, 2);
        await checkOut(shop.basket, '£13.00');
    });

    const checkout = web.create(CheckoutPage);
    await checkout.form.postcode.fill('SW1A 1AA');
    await checkout.form.delivery.select('nextDay');
    await checkout.form.total.expectText('Total: £17.95');
    await checkout.form.placeOrder.click();

    await checkout.confirmation.expectMessage(/Order #\d+ confirmed/);
    expect(await parcelOf(await checkout.orderId())).toBeDefined();
});

test('an order is handed to the delivery company', {
    tag: [TAGS.layer.e2e, TAGS.checkout],
}, async ({ web, product, parcelOf }) => {
    const shop = await web.open(CataloguePage);
    await shop.addToBasket(product.name);
    const checkout = await web.open(CheckoutPage);
    await checkout.form.postcode.fill('SW1A 1AA');
    await checkout.form.placeOrder.click();

    // The shop's part ends here. Ask the other service, through its own API.
    const parcel = await parcelOf(await checkout.orderId());
    expect(parcel).toMatchObject({ postcode: 'SW1A 1AA', status: 'ready' });
});

test('a customer is asked to correct a bad postcode', { tag: [TAGS.checkout] }, async ({ web }) => {
    const checkout = await web.open(CheckoutPage);

    await checkout.form.postcode.fill('12345');
    await checkout.form.placeOrder.click();

    await checkout.form.postcode.expectError('Enter a full UK postcode');
});
```

### `tests/delivery.spec.ts`

```ts
// The second site: the delivery company's, where a courier is signed in instead of a shopper.

import { expect, test } from './fixtures.js';
import { ParcelsPage } from './pages/index.js';

test.use({ identity: { ui: 'courier' } });

test('a courier marks a parcel as delivered', async ({ web, parcel }) => {
    const parcels = await web.open(ParcelsPage);
    await expect(parcels.parcel(parcel.orderId)).toContainText('Ready');

    await parcels.markDelivered(parcel.orderId);

    await expect(parcels.parcel(parcel.orderId)).toContainText('Delivered');
    expect(await parcels.api.get(parcel.id)).toMatchObject({ status: 'delivered' });
});
```

### `tests/catalogue.spec.ts`

```ts
import { randomUUID } from 'node:crypto';
import { expect, test } from './fixtures.js';
import { CataloguePage } from './pages/index.js';

test('a new product can be found by searching', async ({ web, product }) => {
    const shop = await web.open(CataloguePage);

    await shop.catalogue.search.fill(product.name);

    await shop.catalogue.products.expectColumnTexts('name', [product.name]);
    await shop.catalogue.products.expectColumnTexts('price', ['£6.50']);
});

test('a search with no matches says so', async ({ web }) => {
    const shop = await web.open(CataloguePage);

    await shop.catalogue.search.fill('lawnmower');

    await shop.catalogue.noMatches.expectVisible();
    await shop.catalogue.products.expectEmpty();
});

test('a product created through the API is shown', async ({ web }) => {
    const shop = web.create(CataloguePage);
    const name = `Jam jar ${randomUUID().slice(0, 8)}`;
    // As the administrator: the default identity for the API.
    await shop.api.post({ name, price: 4, stock: 2 });

    // As the shopper: the default identity for the browser.
    await shop.goto();
    await shop.catalogue.search.fill(name);
    await shop.catalogue.products.expectColumnTexts('price', ['£4.00']);
});

test('a sold out product cannot be added', async ({ web }) => {
    const shop = await web.open(CataloguePage);
    const soldOut = await shop.api.filterBy({ stock: 0 });

    expect(soldOut).not.toHaveLength(0);
    for (const { name } of soldOut) {
        await expect(shop.addButton(name)).toBeDisabled();
    }
});

test('the customer can retry when the products fail to load', async ({ page, web }) => {
    // Fail the first request only: hard to arrange for real, easy to arrange here.
    await page.route(
        '**/api/products',
        async (route) => {
            await route.fulfill({ status: 503 });
        },
        { times: 1 },
    );
    const shop = await web.open(CataloguePage);
    await shop.catalogue.loadError.expectVisible();

    await shop.catalogue.loadError.elements.retry.click();

    await shop.catalogue.loadError.expectHidden();
    await expect(shop.addButton('Mug')).toBeEnabled();
});

test('a low stock level is shown', async ({ web }) => {
    const shop = web.create(CataloguePage);
    // The mock must match the API's schema, so it cannot drift from the real response.
    await shop.util.network.mock.operation('shop', 'listProducts', [
        { id: 99, name: 'Last spoon', price: 2, stock: 1 },
    ]);

    await shop.goto();

    await shop.catalogue.products.expectColumnTexts('stock', ['1']);
});
```

### `tests/login.spec.ts`

```ts
import { expect, test } from './fixtures.js';
import { CataloguePage, CourierLoginPage, LoginPage, ParcelsPage } from './pages/index.js';

// These tests sign in themselves, so the browser starts signed out.
test.use({ identity: { ui: 'guest' } });

test('a customer signs in and lands in the shop', async ({ web }) => {
    const login = await web.open(LoginPage);

    await login.signIn('sam@example.com', 'demo-password');

    await web.create(CataloguePage).header.greeting.expectText('Signed in as Sam');
});

test('a wrong password is reported', async ({ web }) => {
    const login = await web.open(LoginPage);

    await login.signIn('sam@example.com', 'not-the-password');

    await login.form.error.expectMessage('Email or password is incorrect.');
});

test('a guest signs in on the way to the checkout', async ({ page, web }) => {
    await page.goto('/checkout');

    await web.create(LoginPage).signIn('sam@example.com', 'demo-password');

    await expect(page).toHaveURL('/checkout');
});

test('the delivery site asks a visitor to sign in as a courier', async ({ page, web }) => {
    const parcels = web.create(ParcelsPage);
    const login = web.create(CourierLoginPage);

    await parcels.goto();
    await expect(page).toHaveURL(login.path);

    await login.signIn('C-204', '4821');
    await expect(page).toHaveURL(parcels.path);
});
```

## Generated Tests

With `generateTests: true`, `generate-api` writes API tests for every endpoint, and `generate-ui`
writes tests for each page object. You write none of this code. The folder is
[shared in Git](https://github.com/mrcankleds/pw-booty-strap/tree/main/examples/tests/generated),
so you can read every file:

```text
tests/generated/
├── api/
│   ├── shop/
│   │   ├── products/            one folder for each endpoint
│   │   │   ├── crud.spec.ts
│   │   │   ├── validation.spec.ts
│   │   │   ├── access.spec.ts
│   │   │   ├── permissions.spec.ts
│   │   │   ├── no-changes.spec.ts
│   │   │   └── data.ts          the values that the tests send
│   │   ├── products-photo/      uploads a file
│   │   └── stock-updates/       opens a stream
│   └── delivery/
│       ├── parcels/             the same files as products
│       └── parcels-proof/       sends a form
└── ui/
    ├── CataloguePage.spec.ts    one file for each page
    ├── CheckoutPage.spec.ts
    ├── CourierLoginPage.spec.ts
    ├── links-and-images.spec.ts
    ├── LoginPage.spec.ts
    └── ParcelsPage.spec.ts
```

In a report, the tests have titles like these:

```text
/products CRUD tests › PUT /products/{id} replaces a product
/products access tests › POST /products without a sign-in is refused
/products tests that change nothing › GET /products lists products
/products/{id}/photo CRUD tests › PUT /products/{id}/photo replaces it
/stock/updates tests that change nothing › GET /stock/updates opens a stream
/parcels permission tests › DELETE /parcels/{id} as courier is refused
CataloguePage › shows a message when its list is empty
```

This test from `tests/generated/ui/CataloguePage.spec.ts` checks the page when the API has no
products:

```ts
test('shows a message when its list is empty', { tag: TAGS.run.noChanges }, async ({ web, api }) => {
    const page = await PAGE.openWithEmptyApi({ web, api });

    await PAGE.expectEmptyShown(page);
});
```

The schemas' `example`s, defaults and limits decide the values that the API tests send, so good
examples make good tests. See [Generated API Tests](generated-tests.md) for what each test checks,
[Generated UI Tests](generated-ui-tests.md), [Accessibility](accessibility.md) and
[Lighthouse](lighthouse.md) for the pages, and
[Cleaning Up](cleaning-up.md) for how the data they create is removed.
