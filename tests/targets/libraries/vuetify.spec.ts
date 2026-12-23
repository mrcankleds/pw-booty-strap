import {
    Accordion,
    CustomSelect,
    definePage,
    Dialog,
    Menu,
    Tabs,
    textInput,
} from '../../../src/pom/index.ts';
import { test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** Vuetify (Vue). */
class SettingsPage extends definePage({
    path: libraryPage('vuetify'),
    sections: {
        language: (root) =>
            new CustomSelect(root.getByTestId('language'), {
                // Two elements have the `combobox` role. The outer one takes the clicks.
                trigger: (field) => field.locator('.v-field'),
                options: { english: 'English', french: 'French', welsh: 'Welsh' },
            }),
        more: (root) =>
            new Menu(root.getByRole('main'), {
                trigger: 'More',
                // Its menus are plain lists.
                menu: (main) => main.page().locator('.v-menu.v-overlay--active'),
                items: {
                    export: (menu) => menu.getByText('Export'),
                    archive: (menu) => menu.getByText('Archive'),
                },
            }),
        tabs: (root) =>
            new Tabs(root.getByRole('main'), { tabs: { profile: 'Profile', billing: 'Billing' } }),
        help: (root) => new Accordion(root.getByRole('main'), { items: { privacy: 'Privacy' } }),
        remove: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Delete account?' }), {
                closeButton: 'Keep account',
            }),
        form: {
            name: textInput('Display name'),
            chosen: (root) => root.getByTestId('chosen'),
        },
    },
}) {}

test.describe('Vuetify', () => {
    test('a select chooses an option', async ({ web }) => {
        const { language } = await web.open(SettingsPage);

        await language.select('welsh');
        await language.expectClosed();
        // The field also shows its label, so the options say which one is chosen.
        await language.open();
        await language.options.welsh.expectSelected();
    });

    test('a menu chooses an item', async ({ web }) => {
        const { more, form } = await web.open(SettingsPage);

        await more.select('archive');
        await more.expectClosed();
        await form.chosen.expectText('archive');
    });

    test('tabs and an accordion', async ({ web }) => {
        const { tabs, help } = await web.open(SettingsPage);

        await tabs.select('billing');
        await tabs.expectSelected('billing');
        await help.expand('privacy');
        await help.expectExpanded('privacy');
    });

    test('a dialog and a text field', async ({ web, page }) => {
        const { remove, form } = await web.open(SettingsPage);

        await form.name.fill('Ada');
        await form.name.expectValue('Ada');
        await page.getByRole('button', { name: 'Delete account' }).click();
        await remove.expectOpen();
        await remove.close();
        await remove.expectClosed();
    });
});
