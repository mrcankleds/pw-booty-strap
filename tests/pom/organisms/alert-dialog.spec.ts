import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { AlertDialog } from '../../../src/pom/organisms/alert-dialog/index.ts';
import type { TElementDefinition } from '../../../src/pom/atoms/types.ts';

/** Builds an APG alert dialog that hides itself when any of its buttons is clicked. */
function html(): string {
    return `
<button id="open" onclick="document.getElementById('dlg').hidden = false">Delete file</button>
<div role="alertdialog" id="dlg" aria-modal="true" aria-labelledby="t" aria-describedby="m" hidden>
  <h2 id="t">Confirm deletion</h2>
  <p id="m">This cannot be undone.</p>
  <button data-testid="later">Remind me later</button>
  <button>Cancel</button>
  <button>Delete</button>
</div>
<p id="result"></p>
<script>
  for (const b of document.querySelectorAll('#dlg button')) {
    b.addEventListener('click', () => {
      document.getElementById('result').textContent = b.textContent;
      document.getElementById('dlg').hidden = true;
    });
  }
</script>`;
}

test.describe('alert dialog component', () => {
    test('confirm clicks the confirm button and waits for close', async ({ page }) => {
        await page.setContent(html());
        const alert = new AlertDialog(page.getByRole('alertdialog', { name: 'Confirm deletion' }), {
            confirmButton: 'Delete',
            cancelButton: 'Cancel',
        });
        await alert.expectClosed();
        await page.getByRole('button', { name: 'Delete file' }).click();
        await alert.expectOpen();
        expect(await alert.isOpen()).toBe(true);

        await alert.confirm();
        expect(await alert.isClosed()).toBe(true);
        await expect(page.locator('#result')).toHaveText('Delete');
    });

    test('cancel clicks the cancel button and waits for close', async ({ page }) => {
        await page.setContent(html());
        const alert = new AlertDialog(page.getByRole('alertdialog'), {
            confirmButton: 'Delete',
            cancelButton: 'Cancel',
        });
        await page.getByRole('button', { name: 'Delete file' }).click();
        await alert.cancel();
        await alert.expectClosed();
        await expect(page.locator('#result')).toHaveText('Cancel');
    });

    test('reads the message from aria-describedby or an override', async ({ page }) => {
        await page.setContent(html());
        await page.getByRole('button', { name: 'Delete file' }).click();
        const described = new AlertDialog(page.getByRole('alertdialog'), {
            confirmButton: 'Delete',
        });
        expect(await described.message()).toBe('This cannot be undone.');
        await described.expectMessage(/cannot be undone/);

        const overridden = new AlertDialog(page.getByRole('alertdialog'), {
            confirmButton: 'Delete',
            message: (root) => root.getByRole('heading'),
        });
        await overridden.expectExactMessage('Confirm deletion');
        expect(overridden.locators.message).toBeDefined();
    });

    test('cancel without a cancel button and message without a target explain themselves', async ({
        page,
    }) => {
        await page.setContent('<div role="alertdialog"><button>OK</button></div>');
        const alert = new AlertDialog(page.getByRole('alertdialog'), { confirmButton: 'OK' });
        await expect(alert.cancel()).rejects.toThrow(/cancelButton/u);
        await expect(alert.message()).rejects.toThrow(/aria-describedby/u);
        await expect(alert.expectMessage('Sure?', { timeout: 200 })).rejects.toThrow(
            /AlertDialog has no message/u,
        );
    });

    test('waits for an aria-describedby that is added late', async ({ page }) => {
        await page.setContent(`<div role="alertdialog"><p id="m">Sure?</p><button>OK</button></div>
            <script>setTimeout(() => {
                document.querySelector('div').setAttribute('aria-describedby', 'm');
            }, 300);</script>`);
        const alert = new AlertDialog(page.getByRole('alertdialog'), { confirmButton: 'OK' });

        await alert.expectExactMessage('Sure?');
    });

    test('partial and exact message, with RegExp button names', async ({ page }) => {
        await page.setContent(html());
        await page.getByRole('button', { name: 'Delete file' }).click();
        const alert = new AlertDialog(page.getByRole('alertdialog'), { confirmButton: /^Del/ });

        await alert.expectMessage('cannot be undone');
        await alert.expectExactMessage('This cannot be undone.');
        await expect(
            alert.expectExactMessage('cannot be undone', { timeout: 200 }),
        ).rejects.toThrow();
        await alert.confirm();
        await expect(page.locator('#result')).toHaveText('Delete');
    });

    test('joins a message that several elements describe, in the order of their ids', async ({
        page,
    }) => {
        await page.setContent(`
<div role="alertdialog" aria-label="Delete" aria-describedby="why what">
  <p id="what">Report.pdf (1 MB)</p><p id="why">This cannot be undone.</p><button>Delete</button>
</div>`);
        const alert = new AlertDialog(page.getByRole('alertdialog'), { confirmButton: 'Delete' });

        expect(await alert.message()).toBe('This cannot be undone. Report.pdf (1 MB)');
        await alert.expectMessage('undone. Report.pdf (1');
        await alert.expectMessage(/^This cannot/);
        await alert.expectExactMessage('This cannot be undone. Report.pdf (1 MB)');
        await expect(
            alert.expectExactMessage('Report.pdf (1 MB)', { timeout: 200 }),
        ).rejects.toThrow();
        await expect(alert.expectMessage('Photo', { timeout: 200 })).rejects.toThrow();
    });

    test('confirm and cancel wait for a dialog that opens late', async ({ page }) => {
        await page.setContent(html());
        const alert = new AlertDialog(page.getByRole('alertdialog'), {
            confirmButton: 'Delete',
            cancelButton: 'Cancel',
        });

        await page.evaluate(
            "setTimeout(() => document.getElementById('dlg').removeAttribute('hidden'), 300)",
        );
        await alert.cancel();
        await expect(page.locator('#result')).toHaveText('Cancel');
    });

    test('a dialog that never opens or is missing fails', async ({ page }) => {
        test.setTimeout(30_000);
        await page.setContent(html());
        const closed = new AlertDialog(page.getByRole('alertdialog'), {
            confirmButton: 'Delete',
            cancelButton: 'Cancel',
        });
        const missing = new AlertDialog(page.locator('#missing'), { confirmButton: 'Delete' });

        await expect(closed.confirm()).rejects.toThrow('Alert dialog is not open');
        await expect(closed.cancel()).rejects.toThrow('Alert dialog is not open');
        await expect(missing.expectMessage('', { timeout: 200 })).rejects.toThrow(
            'Alert dialog is not on the page',
        );
        await expect(missing.expectExactMessage('', { timeout: 200 })).rejects.toThrow(
            'Alert dialog is not on the page',
        );
    });

    test('supports custom elements with typed names', async ({ page }) => {
        await page.setContent(html());
        const alert = new AlertDialog<{
            confirmButton: string;
            elements: { later: ElementDescriptor<Button>; heading: TElementDefinition };
        }>(page.getByRole('alertdialog'), {
            confirmButton: 'Delete',
            elements: {
                later: button('Remind me later'),
                heading: (root) => root.getByRole('heading'),
            },
        });
        await page.getByRole('button', { name: 'Delete file' }).click();
        await alert.elements.later.expectVisible();
        await alert.elements.heading.expectText('Confirm deletion');
        await expect(alert.locators.later).toBeVisible();
        await expect(alert.locators.heading).toHaveText('Confirm deletion');
        await alert.elements.later.click();
        await alert.expectClosed();
    });

    test('infers unannotated nested resolvers and rejects misconfiguration', ({ page }) => {
        const root = page.getByRole('alertdialog');
        const inferred = new AlertDialog(root, {
            confirmButton: (scope) => scope.getByText('Delete'),
            elements: {
                later: (scope) => scope.getByTestId('later'),
                title: (scope) => scope.locator('h2'),
            },
        });
        expect(inferred.locators.later).toBeDefined();
        expect(inferred.locators.title).toBeDefined();

        interface ILaterConfig {
            confirmButton: string;
            elements: { later: ElementDescriptor<Button> };
        }
        // @ts-expect-error -- the declared `later` button is missing from the configuration
        const missing = new AlertDialog<ILaterConfig>(root, { confirmButton: 'Delete' });
        expect(missing).toBeDefined();
        expect(
            () =>
                new AlertDialog(root, {
                    confirmButton: 'Delete',
                    elements: { confirmButton: root },
                }),
        ).toThrow(/confirmButton/u);
    });
});
