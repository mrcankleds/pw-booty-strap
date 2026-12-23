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
