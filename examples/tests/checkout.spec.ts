import { expect, test } from './fixtures.js';
import { CataloguePage, CheckoutPage } from './pages/index.js';
import { TAGS } from './tags.js';

/** Reads its parameter's type from the page, so no type needs importing. */
async function checkOut(basket: CataloguePage['basket'], total: string): Promise<void> {
    await basket.elements.total.expectText(`Total: ${total}`);
    await basket.elements.checkout.click();
}

test(
    'a customer buys two of a product with next day delivery',
    { tag: [TAGS.layer.e2e, TAGS.checkout] },
    async ({ web, product, parcelOf }) => {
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
    },
);

test(
    'an order is handed to the delivery company',
    { tag: [TAGS.layer.e2e, TAGS.checkout] },
    async ({ web, product, parcelOf }) => {
        const shop = await web.open(CataloguePage);
        await shop.addToBasket(product.name);
        const checkout = await web.open(CheckoutPage);
        await checkout.form.postcode.fill('SW1A 1AA');
        await checkout.form.placeOrder.click();

        // The shop's part ends here. Ask the other service, through its own API.
        const parcel = await parcelOf(await checkout.orderId());
        expect(parcel).toMatchObject({ postcode: 'SW1A 1AA', status: 'ready' });
    },
);

test('a customer is asked to correct a bad postcode', { tag: [TAGS.checkout] }, async ({ web }) => {
    const checkout = await web.open(CheckoutPage);

    await checkout.form.postcode.fill('12345');
    await checkout.form.placeOrder.click();

    await checkout.form.postcode.expectError('Enter a full UK postcode');
});
