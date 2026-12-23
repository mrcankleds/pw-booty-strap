import { Combobox, CustomSelect, DatePicker, definePage, Menu } from '../../../src/pom/index.ts';
import { test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** Kendo UI for jQuery: its open-source core, whose widgets are also in the commercial version. */
class OrderPage extends definePage({
    path: libraryPage('kendo'),
    sections: {
        size: (root) =>
            new CustomSelect(root.locator('.k-dropdownlist'), {
                // The widget has the `combobox` role itself.
                trigger: (field) => field,
                options: { small: 'Small', medium: 'Medium', large: 'Large' },
            }),
        colour: (root) =>
            new Combobox(root.locator('.k-combobox'), {
                options: { red: 'Red', green: 'Green', grey: 'Grey' },
            }),
        delivery: (root) =>
            new DatePicker(root.locator('.k-datepicker'), {
                input: (field) => field.getByRole('combobox'),
                trigger: (field) => field.getByRole('button'),
                dialog: () => root.locator('.k-calendar-container'),
                heading: (calendar) => calendar.locator('.k-calendar-nav-fast'),
                previousMonth: 'Previous',
                nextMonth: 'Next',
            }),
        more: (root) =>
            new Menu(root.locator('#actions'), {
                trigger: (bar) => bar.getByRole('menuitem', { name: 'More' }),
                items: { duplicate: 'Duplicate', archive: 'Archive' },
            }),
        results: { chosen: (root) => root.getByTestId('chosen') },
    },
}) {}

test.describe('Kendo UI', () => {
    test('a dropdown list chooses an option', async ({ web }) => {
        const { size } = await web.open(OrderPage);

        await size.expectSelected('small');
        await size.select('large');
        await size.expectClosed();
        await size.expectSelected('large');
    });

    test('a combobox filters and chooses', async ({ web }) => {
        const { colour } = await web.open(OrderPage);

        await colour.type('Gr');
        await colour.expectOptions(['green', 'grey']);
        await colour.select('grey');
        await colour.expectValue('Grey');
    });

    test('a date picker moves between months and picks a day', async ({ web }) => {
        const { delivery } = await web.open(OrderPage);

        await delivery.pick(new Date(2030, 6, 9));
        await delivery.expectValue('2030-07-09');
    });

    test('a menu chooses an item', async ({ web }) => {
        const { more, results } = await web.open(OrderPage);

        await more.select('archive');
        await results.chosen.expectText('Archive');
    });
});
