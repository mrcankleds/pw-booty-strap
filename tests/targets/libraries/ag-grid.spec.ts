import { definePage, Table } from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** AG Grid: a data grid made of `div`s that only draws the rows on screen. */
class StockPage extends definePage({
    path: libraryPage('ag-grid'),
    sections: {
        stock: (root) =>
            new Table(root.getByRole('grid'), {
                columns: { product: 'Product', price: 'Price' },
                // The row of filters below the header has cells too.
                rows: (grid) => grid.locator('.ag-row'),
            }),
    },
}) {}

test.describe('AG Grid', () => {
    test('reads the rows on screen', async ({ web }) => {
        const { stock } = await web.open(StockPage);

        const [first] = await stock.columnTexts('product');
        expect(first).toBe('Pear 001');
        await (await stock.cell(2, 'price')).expectText('198');
        await (await stock.rowWhere('product', 'Mango 003')).expectVisible();
    });

    test('sorts by a column with a filter and by one without', async ({ web }) => {
        const { stock } = await web.open(StockPage);

        await stock.sortBy('price', 'ascending');
        await expect.poll(async () => (await stock.columnTexts('price'))[0]).toBe('1');
        await stock.sortBy('product', 'ascending');
        await expect.poll(async () => (await stock.columnTexts('product'))[0]).toBe('Apple 002');
    });
});
