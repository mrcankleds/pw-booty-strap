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
import { test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** PrimeVue. PrimeNG and PrimeReact come from the same team and share much of the markup. */
class EventPage extends definePage({
    path: libraryPage('primevue'),
    sections: {
        form: {
            title: textInput('Title'),
            isPublic: checkbox('Public'),
            reminder: toggleSwitch('Reminder'),
            chosen: (root) => root.getByTestId('chosen'),
        },
        venue: (root) =>
            new CustomSelect(root.getByTestId('venue'), {
                options: { hall: 'Hall', garden: 'Garden', library: 'Library' },
            }),
        host: (root) =>
            new Combobox(root.getByTestId('host'), { options: { ada: 'Ada', adele: 'Adele' } }),
        day: (root) =>
            new DatePicker(root.getByTestId('day'), {
                input: (field) => field.getByRole('combobox'),
                heading: (calendar) => calendar.locator('.p-datepicker-title'),
            }),
        more: (root) =>
            new Menu(root.getByRole('main'), {
                trigger: 'More',
                items: { copy: 'Copy', export: 'Export' },
            }),
        details: (root) =>
            new Tabs(root.locator('.p-tabs'), { tabs: { guests: 'Guests', food: 'Food' } }),
        help: (root) =>
            new Accordion(root.locator('.p-accordion'), { items: { parking: 'Parking' } }),
        people: (root) =>
            new Table(root.locator('.p-datatable').getByRole('table'), {
                columns: { name: 'Name', seats: 'Seats' },
            }),
        remove: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Delete this event?' }), {
                closeButton: 'Close',
            }),
    },
}) {}

test.describe('PrimeVue', () => {
    test('a text field, a checkbox and a switch', async ({ web }) => {
        const { form } = await web.open(EventPage);

        await form.title.fill('Reunion');
        await form.title.expectValue('Reunion');
        await form.isPublic.check();
        await form.isPublic.expectChecked();
        await form.reminder.check();
        await form.reminder.expectChecked();
    });

    test('a select chooses an option', async ({ web }) => {
        const { venue } = await web.open(EventPage);

        await venue.select('garden');
        await venue.expectClosed();
        await venue.expectSelected('garden');
    });

    test('an autocomplete filters and chooses', async ({ web }) => {
        const { host } = await web.open(EventPage);

        await host.type('Ad');
        await host.expectOptions(['ada', 'adele']);
        await host.select('adele');
        await host.expectValue('Adele');
    });

    test('a date picker moves between months and picks a day', async ({ web }) => {
        const { day } = await web.open(EventPage);

        await day.pick(new Date(2030, 6, 9));
        await day.expectValue('2030-07-09');
    });

    test('a menu chooses an item', async ({ web }) => {
        const { more, form } = await web.open(EventPage);

        // PrimeVue's documented menu button never says that the menu is open, so `select` cannot be used.
        await more.trigger.click();
        await more.items.export.click();
        await more.expectClosed();
        await form.chosen.expectText('Export');
    });

    test('tabs and an accordion', async ({ web }) => {
        const { details, help } = await web.open(EventPage);

        await details.select('food');
        await details.expectPanelText('Vegetarian');
        await help.expand('parking');
        await help.expectExpanded('parking');
    });

    test('a table sorts', async ({ web }) => {
        const { people } = await web.open(EventPage);

        await people.sortBy('name', 'ascending');
        await people.expectColumnTexts('name', ['Ada', 'Grace']);
        await people.sortBy('seats', 'descending');
        await people.expectColumnTexts('seats', ['2', '1']);
    });

    test('a dialog opens and closes', async ({ web, page }) => {
        const { remove } = await web.open(EventPage);

        await page.getByRole('button', { name: 'Delete event' }).click();
        await remove.expectOpen();
        await remove.close();
        await remove.expectClosed();
    });
});
