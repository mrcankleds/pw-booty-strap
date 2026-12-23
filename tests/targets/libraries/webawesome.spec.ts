import {
    Accordion,
    checkbox,
    CustomSelect,
    definePage,
    Dialog,
    Menu,
    Tabs,
    textInput,
    toggleSwitch,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/**
 * Web Awesome, the successor to Shoelace: web components for any framework. The `listbox`, `menu` and
 * `tablist` are inside shadow roots, and their items are outside them.
 */
class BookingPage extends definePage({
    path: libraryPage('webawesome'),
    sections: {
        form: {
            guest: textInput('Guest name'),
            late: checkbox('Late arrival'),
            reminders: toggleSwitch('Email reminders'),
            chosen: (root) => root.getByTestId('chosen'),
        },
        room: (root) =>
            new CustomSelect(root.locator('wa-select'), {
                options: {
                    double: () => root.getByRole('option', { name: 'Double' }),
                    family: () => root.getByRole('option', { name: 'Family' }),
                },
            }),
        more: (root) =>
            new Menu(root.locator('wa-dropdown'), {
                trigger: 'More',
                items: {
                    print: () => root.getByRole('menuitem', { name: 'Print' }),
                    share: () => root.getByRole('menuitem', { name: 'Share' }),
                },
            }),
        details: (root) =>
            new Tabs(root.locator('wa-tab-group'), {
                tabList: (group) => group,
                tabs: { stay: 'Stay', extras: 'Extras' },
            }),
        rules: (root) =>
            new Accordion(root.locator('wa-details'), { items: { house: 'House rules' } }),
        cancel: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Cancel this booking?' }), {
                closeButton: 'Close',
            }),
    },
}) {
    /** Waits until every component has loaded, because the page loads each from its own file. */
    public override async waitUntilReady(): Promise<void> {
        await this.page.locator('body[data-ready]').waitFor({ state: 'attached' });
    }
}

test.describe('Web Awesome', () => {
    test('a text field, a checkbox and a switch', async ({ web, page }) => {
        const { form } = await web.open(BookingPage);

        await form.guest.fill('Ada');
        await form.guest.expectValue('Ada');
        // The library draws its own box over the real one, so click the label, as a person can.
        await page.getByText('Late arrival').click();
        await form.late.expectChecked();
        await page.getByText('Email reminders').click();
        await form.reminders.expectChecked();
    });

    test('a select chooses an option', async ({ web }) => {
        const { room } = await web.open(BookingPage);

        await room.select('double');
        await room.expectClosed();
        await room.open();
        await room.expectSelected('double');
    });

    test('a dropdown chooses an item', async ({ web }) => {
        const { more, form } = await web.open(BookingPage);

        await more.open();
        await more.close();
        await more.select('share');
        await more.expectClosed();
        await form.chosen.expectText('share');
    });

    test('tabs and a disclosure', async ({ web }) => {
        const { details, rules } = await web.open(BookingPage);

        await details.select('extras');
        await details.expectSelected('extras');
        await details.expectPanelText('Breakfast included');
        await rules.expand('house');
        await rules.expectExpanded('house');
    });

    test('a dialog opens and closes', async ({ web, page }) => {
        const { cancel } = await web.open(BookingPage);

        await page.getByRole('button', { name: 'Cancel booking' }).click();
        await cancel.expectOpen();
        await cancel.close();
        await cancel.expectClosed();
    });

    test('the page loads nothing from the internet', async ({ web, blocked }) => {
        await web.open(BookingPage);

        expect(blocked).toEqual([]);
    });
});
