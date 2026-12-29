import { definePage, Table } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG sortable table: students enrolled in WAI-ARIA 101. */
class TablePage extends definePage({
    path: apgPath('table', 'sortable-table'),
    sections: {
        students: (root) =>
            new Table(root.locator('table.sortable'), {
                columns: {
                    firstName: 'First Name',
                    lastName: 'Last Name',
                    company: 'Company',
                    number: 'Favorite Number',
                },
            }),
    },
}) {}

test.describe('APG sortable table', () => {
    test('reads rows, cells and columns', async ({ web }) => {
        const { students } = await web.open(TablePage);

        await students.expectRowCount(await students.rowCount());
        expect(await students.rowCount()).toBe(4);
        const first = await students.cell(0, 'firstName');
        expect((await first.text()).trim()).toBe('Fred');
        const row = await students.rowWhere('lastName', 'James');
        await expect(row.locator).toContainText('Sara');
    });

    test('starts sorted by last name, ascending', async ({ web }) => {
        const { students } = await web.open(TablePage);

        await students.expectSortedBy('lastName', 'ascending');
        const names = await students.columnTexts('lastName');
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    test('sorts by another column in both directions', async ({ web }) => {
        const { students } = await web.open(TablePage);

        await students.sortBy('firstName', 'ascending');
        await students.expectSortedBy('firstName', 'ascending');
        const ascending = await students.columnTexts('firstName');
        expect(ascending).toEqual([...ascending].sort((a, b) => a.localeCompare(b)));

        await students.sortBy('firstName', 'descending');
        await students.expectSortedBy('firstName', 'descending');
        await students.expectColumnTexts('firstName', [...ascending].reverse());
    });

    test('sorts a numeric column numerically, not alphabetically', async ({ web }) => {
        const { students } = await web.open(TablePage);
        const expected = (await students.columnTexts('number')).map(Number).sort((a, b) => a - b);

        await students.sortBy('number', 'ascending');
        await students.expectSortedBy('number', 'ascending');
        await expect
            .poll(async () => (await students.columnTexts('number')).map(Number))
            .toEqual(expected);
    });
});
