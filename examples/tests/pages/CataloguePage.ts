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
