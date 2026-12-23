import {
    CustomSelect,
    definePage,
    Pagination,
    Select,
    Table,
    textInput,
} from '../../../src/pom/index.ts';
import { test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** Select2, flatpickr and DataTables, which many server-rendered sites use. */
class StaffPage extends definePage({
    path: libraryPage('jquery-plugins'),
    sections: {
        office: (root) =>
            new CustomSelect(root.locator('#office-field'), {
                options: { london: 'London', paris: 'Paris', rome: 'Rome' },
            }),
        staff: (root) =>
            new Table(root.getByRole('table', { name: 'Staff' }), {
                columns: { name: /^Name/u, office: /^Office/u },
            }),
        pages: (root) => new Pagination(root.getByRole('navigation', { name: 'pagination' })),
        // The days of this calendar have no roles, so it is described part by part.
        start: {
            date: textInput('Start date'),
            day: (root) => root.locator('.flatpickr-calendar').getByLabel('June 20, 2030'),
        },
        month: (root) =>
            new Select(root.locator('.flatpickr-calendar').getByLabel('Month'), {
                options: { may: 'May', june: 'June' },
            }),
    },
}) {}

test.describe('jQuery-era plugins', () => {
    test('Select2 chooses an option', async ({ web }) => {
        const { office } = await web.open(StaffPage);

        await office.select('paris');
        await office.expectClosed();
        await office.expectSelected('paris');
    });

    test('flatpickr picks a day, described part by part', async ({ web }) => {
        const { start, month } = await web.open(StaffPage);

        await start.date.click();
        await month.select('june');
        await start.day.click();
        await start.date.expectValue('2030-06-20');
    });

    test('DataTables sorts, filters and changes page', async ({ web, page }) => {
        const { staff, pages } = await web.open(StaffPage);

        await staff.expectRowCount(2);
        await staff.sortBy('name', 'ascending');
        await staff.expectColumnTexts('name', ['Ada', 'Grace']);
        await pages.next();
        await staff.expectColumnTexts('name', ['Linus']);
        await page.getByRole('searchbox', { name: 'Search:' }).fill('rome');
        await staff.expectColumnTexts('office', ['Rome']);
    });
});
