// Testing the second API, with the client generated from delivery-api.yaml.

import { DELIVERY_URL } from '../env.js';
import { expect, test } from './fixtures.js';
import { TAGS } from './tags.js';

test(
    'a parcel can be found by its order number',
    { tag: [TAGS.layer.api] },
    async ({ api, parcel }) => {
        const found = await api.delivery.endpoint('/parcels').filterBy({ orderId: parcel.orderId });

        expect(found).toEqual([parcel]);
    },
);

test(
    'each service accepts only its own token',
    { tag: [TAGS.layer.api] },
    async ({ auth, request }) => {
        const statusWith = async (api: 'shop' | 'delivery'): Promise<number> => {
            const headers = { authorization: await auth.header(api) };
            return (await request.get(`${DELIVERY_URL}/api/parcels`, { headers })).status();
        };

        expect(await statusWith('delivery')).toBe(200);
        expect(await statusWith('shop')).toBe(401);
    },
);
