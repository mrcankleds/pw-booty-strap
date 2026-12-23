import { Combobox, definePage, Dialog, Pagination, Table, Tabs } from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** Ant Design (React). Its select shows options outside the element with the `listbox` role. */
class OrdersPage extends definePage({
    path: libraryPage('antd'),
    sections: {
        status: (root) =>
            new Combobox(root.getByTestId('status'), {
                listbox: () => root.locator('.ant-select-dropdown:visible'),
                options: {
                    packed: (list) =>
                        list.locator('.ant-select-item-option', { hasText: 'Packed' }),
                    sent: (list) => list.locator('.ant-select-item-option', { hasText: 'Sent' }),
                },
            }),
        newOrder: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'New order' }), { closeButton: 'Close' }),
        lists: (root) =>
            new Tabs(root.locator('.ant-tabs'), { tabs: { open: 'Open', closed: 'Closed' } }),
        orders: (root) =>
            new Table(root.getByRole('table'), { columns: { order: 'Order', total: 'Total' } }),
        pages: (root) => new Pagination(root.locator('.ant-pagination')),
    },
}) {}

test.describe('Ant Design', () => {
    test('a select chooses an option', async ({ web, page }) => {
        const { status } = await web.open(OrdersPage);

        await status.select('packed');
        await status.expectClosed();
        await expect(page.getByTestId('status')).toContainText('Packed');
    });

    test('a modal opens and closes', async ({ web, page }) => {
        const { newOrder } = await web.open(OrdersPage);

        await page.getByRole('button', { name: 'New order' }).click();
        await newOrder.expectOpen();
        await newOrder.close();
        await newOrder.expectClosed();
    });

    test('tabs show their panel', async ({ web }) => {
        const { lists } = await web.open(OrdersPage);

        await lists.select('closed');
        await lists.expectPanelText('No closed orders');
    });

    test('a table sorts and changes page', async ({ web }) => {
        const { orders, pages } = await web.open(OrdersPage);

        await orders.expectRowCount(5);
        await orders.sortBy('total', 'ascending');
        await orders.expectSortedBy('total', 'ascending');
        await orders.expectColumnTexts('total', ['0', '1', '2', '3', '4']);
        await pages.next();
        await pages.expectCurrent(2);
        await orders.expectColumnTexts('total', ['5', '6', '7', '8', '9']);
        await pages.goTo(3);
        await pages.expectLastPage();
    });
});
