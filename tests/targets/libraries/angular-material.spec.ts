import {
    Accordion,
    checkbox,
    Combobox,
    CustomSelect,
    DatePicker,
    definePage,
    Dialog,
    Menu,
    Table,
    Tabs,
    textInput,
    toggleSwitch,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

/** Angular Material. Its popups are at the end of the page, outside the application. */
class TripPage extends definePage({
    path: libraryPage('angular-material'),
    sections: {
        form: {
            name: textInput('Trip name'),
            flexible: checkbox('Flexible dates'),
            alerts: toggleSwitch('Price alerts'),
            chosen: (root) => root.getByTestId('chosen'),
        },
        seat: (root) =>
            new CustomSelect(root.locator('mat-form-field', { hasText: 'Class' }), {
                options: { standard: 'Standard', first: 'First' },
            }),
        town: (root) =>
            new Combobox(root.locator('mat-form-field', { hasText: 'Town' }), {
                options: { cork: 'Cork', dublin: 'Dublin', dundee: 'Dundee' },
            }),
        leaving: (root) =>
            new DatePicker(root.getByTestId('leaving'), {
                trigger: 'Open calendar',
                heading: (calendar) => calendar.locator('.mat-calendar-period-button'),
                // The heading is in capitals and each day is named in full.
                monthLabel: (date) => MONTH.format(date).toUpperCase(),
                dayName: (date) => DAY.format(date),
            }),
        more: (root) =>
            new Menu(root.getByRole('main'), {
                trigger: 'More',
                items: { copy: 'Copy', share: 'Share' },
            }),
        parts: (root) =>
            new Tabs(root.locator('mat-tab-group'), {
                tabs: { travel: 'Travel', hotels: 'Hotels' },
            }),
        extras: (root) =>
            new Accordion(root.locator('mat-accordion'), { items: { luggage: 'Luggage' } }),
        stops: (root) =>
            new Table(root.getByRole('table', { name: 'Stops' }), {
                columns: { town: 'Town', nights: 'Nights' },
            }),
        cancel: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Cancel this trip?' }), {
                closeButton: 'Keep trip',
            }),
    },
}) {}

test.describe('Angular Material', () => {
    test('a text field, a checkbox and a switch', async ({ web }) => {
        const { form } = await web.open(TripPage);

        await form.name.fill('Summer');
        await form.name.expectValue('Summer');
        await form.flexible.check();
        await form.flexible.expectChecked();
        await form.alerts.check();
        await form.alerts.expectChecked();
    });

    test('a select chooses an option', async ({ web }) => {
        const { seat } = await web.open(TripPage);

        await seat.select('first');
        await seat.expectClosed();
        await seat.expectSelected('first');
    });

    test('an autocomplete filters and chooses', async ({ web }) => {
        const { town } = await web.open(TripPage);

        await town.type('Du');
        await town.expectOptions(['dublin', 'dundee']);
        await town.select('dundee');
        await town.expectValue('Dundee');
    });

    test('a date picker moves between months and picks a day', async ({ web }) => {
        const { leaving } = await web.open(TripPage);

        await leaving.pick(new Date(2030, 6, 9));
        await leaving.expectValue('7/9/2030');
    });

    test('a menu chooses an item', async ({ web }) => {
        const { more, form } = await web.open(TripPage);

        await more.select('share');
        await more.expectClosed();
        await form.chosen.expectText('share');
    });

    test('tabs and an accordion', async ({ web }) => {
        const { parts, extras } = await web.open(TripPage);

        await parts.select('hotels');
        await parts.expectPanelText('Two hotels');
        await extras.expand('luggage');
        await extras.expectExpanded('luggage');
    });

    test('a table sorts', async ({ web }) => {
        const { stops } = await web.open(TripPage);

        await stops.expectColumnTexts('town', ['Dublin', 'Cork']);
        await stops.sortBy('town', 'ascending');
        await stops.expectColumnTexts('town', ['Cork', 'Dublin']);
        await stops.sortBy('nights', 'descending');
        await stops.expectColumnTexts('nights', ['3', '2']);
    });

    test('a dialog opens and closes', async ({ web, page }) => {
        const { cancel } = await web.open(TripPage);

        await page.getByRole('button', { name: 'Cancel trip' }).click();
        await cancel.expectOpen();
        await cancel.close();
        await cancel.expectClosed();
    });

    test('the page loads nothing from the internet', async ({ web, blocked }) => {
        await web.open(TripPage);

        expect(blocked).toEqual([]);
    });
});
