import { button, Dialog, definePage } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG modal dialog: an "Add Delivery Address" form that can open a second dialog on top. */
class DialogPage extends definePage({
    path: apgPath('dialog-modal', 'dialog'),
    sections: {
        main: { openAddress: button('Add Delivery Address') },
        address: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Add Delivery Address' }), {
                closeButton: 'Cancel',
                elements: {
                    street: (dialog) => dialog.getByLabel('Street:'),
                    city: (dialog) => dialog.getByLabel('City:'),
                    verify: button('Verify Address'),
                    add: button('Add'),
                },
            }),
        verification: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Verification Result' }), {
                closeButton: 'Close',
            }),
    },
}) {}

test.describe('APG modal dialog', () => {
    test('is closed until its button is clicked, and closes again', async ({ web }) => {
        const page = await web.open(DialogPage);
        const { address } = page;

        await address.expectClosed();
        await page.main.openAddress.click();
        await address.expectOpen();
        expect(await address.isOpen()).toBe(true);

        await address.close();
        await address.expectClosed();
    });

    test('moves focus into the dialog and fills its fields', async ({ web }) => {
        const page = await web.open(DialogPage);
        const { address } = page;

        await page.main.openAddress.click();
        await address.expectOpen();
        await expect(address.locators.street).toBeFocused();
        await address.locators.street.fill('1 Main St');
        await address.locators.city.fill('Springfield');
        await expect(address.locators.city).toHaveValue('Springfield');
    });

    test('stacks a second dialog on top and returns focus to the first', async ({ web }) => {
        const page = await web.open(DialogPage);
        const { address, verification } = page;

        await page.main.openAddress.click();
        await address.elements.verify.click();
        await verification.expectOpen();
        await verification.close();
        await verification.expectClosed();
        await address.expectOpen();
        await expect(address.elements.verify.locator).toBeFocused();
    });

    test('closes with Escape', async ({ web }) => {
        const page = await web.open(DialogPage);

        await page.main.openAddress.click();
        await page.address.expectOpen();
        await page.page.keyboard.press('Escape');
        await page.address.expectClosed();
    });
});
