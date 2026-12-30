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
