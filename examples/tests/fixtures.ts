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
