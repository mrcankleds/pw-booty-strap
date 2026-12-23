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
