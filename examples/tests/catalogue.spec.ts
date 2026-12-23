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
