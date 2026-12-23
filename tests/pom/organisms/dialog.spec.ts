import { expect, test, type Locator } from '@playwright/test';
import {
    BaseComponent,
    Button,
    button,
    createElementMap,
    defineElement,
    Dialog,
    type ElementDescriptor,
} from '../../../src/pom/index.ts';

const HTML = `
<section role="dialog" aria-label="Confirm">
  <h2>Edit profile</h2>
  <div data-testid="dialog-body">Profile form</div>
  <button onclick="this.closest('[role=dialog]').hidden = true">Close</button>
  <button onclick="document.body.dataset.cancelled = 'true'">Cancel</button>
  <button onclick="document.body.dataset.saved = 'true'">Save changes</button>
</section>`;

const ACCORDION_HTML = `
<section data-testid="accordion">
  <button aria-expanded="false" onclick="this.setAttribute('aria-expanded', 'true')">Details</button>
  <div data-testid="details-panel">More details</div>
</section>`;

class CheckoutButton extends Button {
    public async clickAndMark(): Promise<void> {
        await this.click();
    }
}

class CheckoutDialog extends Dialog<{
    closeButton: string;
    elements: { save: ElementDescriptor<CheckoutButton> };
}> {
    public async save(): Promise<void> {
        await this.elements.save.clickAndMark();
    }
}

class CustomComponent extends BaseComponent<{ heading: Locator }> {
    public constructor(root: Locator, locators: { heading: Locator }) {
        super(root, locators);
    }

    public heading(): Locator {
        return this.requireLocator('heading');
    }
}

test.describe('config-driven dialog components', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(HTML);
    });

    test('generates typed button elements and raw locators from accessible names', async ({
        page,
    }) => {
        const container = page.getByRole('dialog');
        const header = container.getByRole('heading', { name: 'Edit profile' });
        const body = container.getByTestId('dialog-body');
        const dialog = new Dialog(container, {
            closeButton: 'Close',
            header,
            body,
            elements: {
                bodyContent: (root) => root.getByTestId('dialog-body'),
                cancel: button('Cancel'),
                save: button('Save changes'),
            },
        });

        expect(await dialog.isOpen()).toBe(true);
        expect(await dialog.isClosed()).toBe(false);
        await dialog.expectOpen();
        await expect(dialog.locators.cancel).toBeVisible();
        await expect(dialog.locators.save).toBeVisible();
        expect(dialog.locators.header).toBe(header);
        expect(dialog.locators.body).toBe(body);
        await expect(header).toBeVisible();
        await expect(body).toContainText('Profile form');
        await expect(dialog.locators.bodyContent).toContainText('Profile form');
        await dialog.elements.bodyContent.expectVisible();

        await dialog.elements.cancel.click();
        await expect(page.locator('body')).toHaveAttribute('data-cancelled', 'true');
        await dialog.elements.save.click();
        await expect(page.locator('body')).toHaveAttribute('data-saved', 'true');

        await dialog.close();
        expect(await dialog.isOpen()).toBe(false);
        expect(await dialog.isClosed()).toBe(true);
        await dialog.expectClosed();
    });

    test('allows dialogs without extra elements', async ({ page }) => {
        const dialog = new Dialog(page.getByRole('dialog'), { closeButton: 'Close' });

        await dialog.close();
        await dialog.expectClosed();
    });

    test('rejects names that collide in the dialog locator namespace', ({ page }) => {
        const root = page.getByRole('dialog');
        expect(
            () => new Dialog(root, { closeButton: 'Close', elements: { closeButton: root } }),
        ).toThrow('"closeButton" is defined more than once (closeButton, elements.closeButton)');
        expect(
            () =>
                new Dialog(root, {
                    closeButton: 'Close',
                    header: root,
                    elements: { header: root },
                }),
        ).toThrow('"header" is defined more than once (elements.header, header)');
    });

    test('supports a close control outside the dialog container', async ({ page }) => {
        await page.setContent(`
          <button onclick="document.querySelector('[role=dialog]').hidden = true">Dismiss</button>
          <section role="dialog" aria-label="External close">Content</section>`);
        const dialog = new Dialog(page.getByRole('dialog'), {
            closeButton: page.getByRole('button', { name: 'Dismiss' }),
        });

        await dialog.close();
        await dialog.expectClosed();
    });

    test('builds a Button subclass that a declared dialog names', async ({ page }) => {
        const dialog = new CheckoutDialog(page.getByRole('dialog'), {
            closeButton: 'Close',
            elements: { save: defineElement(CheckoutButton, 'Save changes') },
        });

        await dialog.save();
        await expect(page.locator('body')).toHaveAttribute('data-saved', 'true');
    });

    test('creates generic typed elements for dynamic component content', async ({ page }) => {
        await page.setContent(ACCORDION_HTML);
        const elements = createElementMap(page.getByTestId('accordion'), {
            trigger: (root) => root.getByRole('button', { name: 'Details' }),
            panel: (root) => root.getByTestId('details-panel'),
        });

        await elements.locators.trigger.click();
        await expect(elements.locators.trigger).toHaveAttribute('aria-expanded', 'true');
        await elements.elements.panel.expectText('More details');
    });

    test('lets custom components use their root and locators', async ({ page }) => {
        const component = new CustomComponent(page.getByRole('dialog'), {
            heading: page.getByRole('dialog'),
        });

        await component.expectVisible();
        await expect(component.heading()).toBeVisible();
    });
});

export type TTypedDialogCancelLocator = Dialog<{
    closeButton: string;
    elements: { cancel: ElementDescriptor<Button> };
}>['locators']['cancel'];

type TDialogWithoutSave = Dialog<{
    closeButton: string;
    elements: { cancel: ElementDescriptor<Button> };
}>;
type TDialogWithoutSaveElements = TDialogWithoutSave['elements'];
type TDialogWithoutSaveLocators = TDialogWithoutSave['locators'];
// @ts-expect-error save was not configured
export type TUnavailableDialogElement = TDialogWithoutSaveElements['save'];
// @ts-expect-error save was not configured
export type TUnavailableDialogLocator = TDialogWithoutSaveLocators['save'];

const LATE_HTML = `
<button onclick="setTimeout(() => { document.querySelector('[role=dialog]').hidden = false; document.body.dataset.shown = 'true'; }, 300)">Show</button>
<button onclick="document.querySelector('[role=dialog]').hidden = true">Dismiss</button>
<section role="dialog" aria-label="Late" hidden>
  <h2>Late dialog</h2>
  <button onclick="this.closest('[role=dialog]').hidden = true">Close</button>
</section>`;

test.describe('closing a dialog that has no trigger', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(LATE_HTML);
    });

    for (const [label, closeName] of [
        ['inside', 'Close'],
        ['outside', 'Dismiss'],
    ] as const) {
        test(`waits for a late dialog, then closes it from ${label}`, async ({ page }) => {
            const root = page.getByRole('dialog', { includeHidden: true });
            const dialog = new Dialog(root, {
                closeButton: page.getByRole('button', { name: closeName }),
            });

            await page.getByRole('button', { name: 'Show' }).click();
            await dialog.close();

            // The delayed opening has happened, so a close that ran too early cannot pass.
            await expect(page.locator('body')).toHaveAttribute('data-shown', 'true');
            await expect(root).toBeHidden();
        });
    }

    test('fails when the dialog never opens', async ({ page }) => {
        const dialog = new Dialog(page.getByRole('dialog'), {
            closeButton: page.getByRole('button', { name: 'Dismiss' }),
        });

        await expect(dialog.close()).rejects.toThrow('Dialog is not open');
    });

    test('takes resolver parts and a regular-expression close name', async ({ page }) => {
        const dialog = new Dialog(page.getByRole('dialog'), {
            closeButton: /^Clo/u,
            header: (root) => root.getByRole('heading'),
        });

        await page.getByRole('button', { name: 'Show' }).click();
        await dialog.expectOpen({ timeout: 2_000 });
        await expect(dialog.locators.header ?? page.locator('missing')).toHaveText('Late dialog');
        await dialog.close();
    });
});

test.describe('modal dialog keyboard support', () => {
    test('closes with Escape and checks focus', async ({ page }) => {
        await page.setContent(`<button>Outside</button>
            <section role="dialog" onkeydown="if (event.key === 'Escape') this.hidden = true"><button>Close</button></section>`);
        const dialog = new Dialog(page.getByRole('dialog'), { closeButton: 'Close' });

        await expect(dialog.expectFocusInside({ timeout: 200 })).rejects.toThrow(
            'Expected focus to be inside',
        );
        await page.getByRole('button', { name: 'Close' }).focus();
        await dialog.expectFocusInside();
        await dialog.closeWithEscape();
        await dialog.expectClosed();
        await expect(dialog.closeWithEscape()).rejects.toThrow('Dialog is not open');
    });
});
