import {
    Accordion,
    checkbox,
    Combobox,
    CustomSelect,
    definePage,
    Dialog,
    Menu,
    Pagination,
    Tabs,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** MUI (React). While one of its popups is open, the rest of the page is hidden from assistive technology. */
class BookingPage extends definePage({
    path: libraryPage('mui'),
    sections: {
        cabin: (root) =>
            new CustomSelect(root.locator('.MuiFormControl-root', { hasText: 'Cabin' }), {
                options: { economy: 'Economy', business: 'Business', first: 'First' },
            }),
        account: (root) =>
            new Menu(root.getByRole('main'), {
                trigger: 'Account',
                items: { profile: 'Profile', logOut: 'Log out' },
            }),
        cancel: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Cancel this booking?' }), {
                closeButton: 'Keep it',
            }),
        city: (root) =>
            new Combobox(root.locator('.MuiAutocomplete-root'), {
                options: { paris: 'Paris', prague: 'Prague', lisbon: 'Lisbon' },
            }),
        trip: (root) =>
            new Tabs(root.getByRole('region', { name: 'Trip' }), {
                tabs: { outbound: 'Outbound', return: 'Return' },
            }),
        extras: (root) => new Accordion(root.getByRole('main'), { items: { bags: 'Bags' } }),
        pages: (root) => new Pagination(root.getByRole('navigation')),
        choices: {
            // MUI 5 marks its switch up as a checkbox.
            offers: checkbox('Email me offers'),
            window: checkbox('Window seat'),
            lastChoice: (root) => root.getByTestId('last-choice'),
        },
    },
}) {}

test.describe('MUI', () => {
    test('a select chooses while the page is hidden behind it', async ({ web }) => {
        const { cabin } = await web.open(BookingPage);

        await cabin.expectSelected('economy');
        await cabin.open();
        await cabin.close();
        await cabin.select('business');
        await cabin.expectSelected('business');
    });

    test('a menu opens, closes and chooses', async ({ web }) => {
        const { account, choices } = await web.open(BookingPage);

        await account.expectClosed();
        await account.open();
        await account.close();
        await account.select('logOut');
        await account.expectClosed();
        await choices.lastChoice.expectText('log out');
    });

    test('a dialog opens and closes', async ({ web, page }) => {
        const { cancel } = await web.open(BookingPage);

        await page.getByRole('button', { name: 'Cancel booking' }).click();
        await cancel.expectOpen();
        await cancel.close();
        await cancel.expectClosed();
    });

    test('an autocomplete filters and chooses', async ({ web }) => {
        const { city } = await web.open(BookingPage);

        await city.type('P');
        await city.expectOptions(['paris', 'prague']);
        await city.select('prague');
        await city.expectValue('Prague');
    });

    test('tabs, an accordion and pagination', async ({ web }) => {
        const { trip, extras, pages } = await web.open(BookingPage);

        await trip.select('return');
        await trip.expectSelected('return');
        await trip.expectPanelText('18:30');
        await extras.expand('bags');
        await extras.expectExpanded('bags');
        await pages.goTo(3);
        await pages.expectCurrent(3);
    });

    test('a switch and a checkbox', async ({ web }) => {
        const { choices } = await web.open(BookingPage);

        await choices.offers.check();
        await choices.offers.expectChecked();
        await choices.window.check();
        await choices.window.expectChecked();
    });

    test('the page loads nothing from the internet', async ({ web, blocked }) => {
        await web.open(BookingPage);

        expect(blocked).toEqual([]);
    });
});
