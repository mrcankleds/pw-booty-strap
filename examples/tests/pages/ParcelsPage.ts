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
