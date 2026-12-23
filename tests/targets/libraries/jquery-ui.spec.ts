import {
    Combobox,
    CustomSelect,
    DatePicker,
    definePage,
    Dialog,
    Tabs,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** jQuery UI, which many older sites still use. Its calendar has few roles. */
class AppointmentPage extends definePage({
    path: libraryPage('jquery-ui'),
    sections: {
        day: (root) =>
            new DatePicker(root.locator('#day-field'), {
                trigger: (field) => field.getByRole('textbox'),
                dialog: () => root.locator('#ui-datepicker-div'),
                heading: (calendar) => calendar.locator('.ui-datepicker-title'),
                grid: (calendar) => calendar.locator('table'),
                previousMonth: (calendar) => calendar.locator('.ui-datepicker-prev'),
                nextMonth: (calendar) => calendar.locator('.ui-datepicker-next'),
            }),
        town: (root) =>
            new Combobox(root.locator('#town-field'), {
                input: (field) => field.getByRole('textbox'),
                listbox: () => root.locator('.ui-autocomplete'),
                options: {
                    dublin: (list) => list.getByText('Dublin'),
                    dundee: (list) => list.getByText('Dundee'),
                },
            }),
        doctor: (root) =>
            new CustomSelect(root.locator('#doctor-field'), {
                options: { ali: 'Dr Ali', byrne: 'Dr Byrne' },
            }),
        details: (root) =>
            new Tabs(root.locator('#details'), { tabs: { reason: 'Reason', history: 'History' } }),
        confirm: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Cancel this visit?' }), {
                closeButton: 'Close',
            }),
    },
}) {}

test.describe('jQuery UI', () => {
    test('a date picker reads the month and picks a day', async ({ web, page }) => {
        const { day } = await web.open(AppointmentPage);

        await day.open();
        expect(await day.displayedMonth()).toBe('May 2030');
        await day.nextMonthView();
        expect(await day.displayedMonth()).toBe('June 2030');
        await day.pick(new Date(2030, 7, 9));
        await expect(page.getByLabel('Day')).toHaveValue('2030-08-09');
    });

    test('an autocomplete filters and chooses', async ({ web, page }) => {
        const { town } = await web.open(AppointmentPage);

        await town.type('Du');
        await town.options.dublin.expectVisible();
        // The field never says that it is open, so choose from the list instead of using `select`.
        await town.options.dundee.click();
        await expect(page.locator('.ui-autocomplete')).toBeHidden();
        await expect(page.getByLabel('Town')).toHaveValue('Dundee');
    });

    test('a select menu chooses an option', async ({ web }) => {
        const { doctor } = await web.open(AppointmentPage);

        await doctor.select('byrne');
        await doctor.expectSelected('byrne');
    });

    test('tabs and a dialog', async ({ web, page }) => {
        const { details, confirm } = await web.open(AppointmentPage);

        await details.select('history');
        await details.expectPanelText('No earlier visits');
        await page.getByRole('button', { name: 'Cancel visit' }).click();
        await confirm.expectOpen();
        await confirm.close();
        await confirm.expectClosed();
    });
});
