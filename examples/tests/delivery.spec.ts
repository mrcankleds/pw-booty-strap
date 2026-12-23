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
