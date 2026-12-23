import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { Alert, Toast } from '../../../src/pom/molecules/alert/index.ts';

const HTML = `
<div role="alert" data-kind="error" id="a1">
  <strong class="t">Upload failed</strong>
  <span class="m">The file was too large.</span>
  <button onclick="this.closest('[role=alert]').hidden = true">Close</button>
  <button onclick="document.body.dataset.retried = 'true'">Retry</button>
</div>
<div role="alert" data-kind="success" id="a2">Profile saved</div>
<div role="status" id="toast">Item deleted <button onclick="this.parentElement.hidden = true; document.body.dataset.undone = 'true'">Undo</button></div>
<div role="status" id="auto" hidden>Saved</div>
<button onclick="const t = document.getElementById('auto'); t.hidden = false; setTimeout(() => { t.hidden = true; }, 300)">Show toast</button>`;

test.describe('alert and toast components', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(HTML);
    });

    test('inline alert with title, message, severity, button and dismiss', async ({ page }) => {
        const alert = new Alert(page.locator('#a1'), {
            dismissButton: 'Close',
            elements: { retry: button('Retry') },
            title: (root) => root.locator('.t'),
            message: (root) => root.locator('.m'),
            severityAttribute: 'data-kind',
        });

        await alert.expectVisible();
        await expect.poll(async () => alert.isVisible()).toBe(true);
        await alert.expectTitle('Upload failed');
        await alert.expectMessage(/too large/);
        expect(await alert.message()).toBe('The file was too large.');
        await alert.expectSeverity('error');
        await expect(alert.locators.retry).toBeVisible();
        await alert.elements.retry.click();
        await expect(page.locator('body')).toHaveAttribute('data-retried', 'true');

        await alert.dismiss();
        await expect.poll(async () => alert.isVisible()).toBe(false);
        await alert.expectHidden();
    });

    test('disambiguates two alerts by text and falls back to root for text', async ({ page }) => {
        const alerts = page.getByRole('alert');
        const first = new Alert(alerts.filter({ hasText: 'Upload failed' }));
        const second = new Alert(alerts.filter({ hasText: 'Profile saved' }));

        await first.expectMessage('too large');
        await second.expectMessage('Profile saved');
        await second.expectTitle('Profile saved');
        expect(await second.message()).toBe('Profile saved');
    });

    test('message() reads what is shown', async ({ page }) => {
        await page.setContent('<div role="alert">Saved<span hidden> (draft 7)</span></div>');

        expect(await new Alert(page.getByRole('alert')).message()).toBe('Saved');
    });

    test('throws clear errors for unconfigured dismiss and severity', async ({ page }) => {
        const alert = new Alert(page.locator('#a2'), {});

        await expect(alert.dismiss()).rejects.toThrow('no dismissButton configured');
        await expect(alert.expectSeverity('success')).rejects.toThrow(
            'no severityAttribute configured',
        );
    });

    test('rejects duplicate names', ({ page }) => {
        const root = page.locator('#a1');
        expect(
            () => new Alert(root, { dismissButton: 'Close', elements: { dismissButton: root } }),
        ).toThrow(
            '"dismissButton" is defined more than once (dismissButton, elements.dismissButton)',
        );
        expect(() => new Alert(root, { title: root, elements: { title: root } })).toThrow(
            '"title" is defined more than once (title, elements.title)',
        );
    });

    test('toast action clicks the button and waits for it to close', async ({ page }) => {
        const toast = new Toast(page.getByRole('status').filter({ hasText: 'Item deleted' }), {
            elements: { undo: button('Undo') },
        });

        await toast.expectVisible();
        await toast.action('undo');
        await toast.expectHidden();
        await expect(page.locator('body')).toHaveAttribute('data-undone', 'true');
    });

    test('toast auto-dismisses without interaction', async ({ page }) => {
        await page.getByRole('button', { name: 'Show toast' }).click();
        const toast = new Toast(page.locator('#auto'));

        await toast.expectAutoDismissed({ timeout: 5_000 });
    });

    test('auto-dismiss fails for a toast that was never seen', async ({ page }) => {
        const missing = new Toast(page.locator('#missing'));
        const hidden = new Toast(page.locator('#auto'));

        await expect(missing.expectAutoDismissed({ timeout: 200 })).rejects.toThrow(
            'Toast was not seen',
        );
        await expect(hidden.expectAutoDismissed({ timeout: 200 })).rejects.toThrow(
            'Toast was not seen',
        );
    });

    test('partial and exact text, with resolver parts and a RegExp button name', async ({
        page,
    }) => {
        const alert = new Alert(page.locator('#a1'), {
            elements: { retry: button(/^Ret/) },
            title: (root) => root.locator('.t'),
            message: (root) => root.locator('.m'),
        });

        await alert.expectTitle('Upload');
        await alert.expectExactTitle('Upload failed');
        await alert.expectMessage('too large');
        await alert.expectExactMessage('The file was too large.');
        await alert.elements.retry.expectVisible();
        await expect(alert.expectExactTitle('Upload', { timeout: 200 })).rejects.toThrow();
        await expect(alert.expectExactMessage('too large', { timeout: 200 })).rejects.toThrow();
    });

    test('a missing alert fails every content assertion', async ({ page }) => {
        const missing = new Alert(page.locator('#missing'));
        const options = { timeout: 200 };

        await expect(missing.expectMessage('', options)).rejects.toThrow();
        await expect(missing.expectExactMessage('', options)).rejects.toThrow();
        await expect(missing.expectTitle('', options)).rejects.toThrow();
        await expect(missing.expectExactTitle('', options)).rejects.toThrow();
        await expect(missing.expectVisible(options)).rejects.toThrow();
    });

    test('an alert made from its root alone has no names', ({ page }) => {
        const alert = new Alert(page.locator('#a1'));
        const toast = new Toast(page.locator('#toast'));

        const alertNames: [keyof typeof alert.elements] extends [never] ? true : false = true;
        const toastNames: [keyof typeof toast.elements] extends [never] ? true : false = true;
        expect([alertNames, toastNames]).toEqual([true, true]);
        expect(Object.keys({ ...alert.elements, ...toast.elements })).toEqual([]);
    });

    test('still-visible toast fails auto-dismiss within the timeout', async ({ page }) => {
        const toast = new Toast(page.locator('#toast'), { elements: { undo: button('Undo') } });

        await expect(toast.expectAutoDismissed({ timeout: 200 })).rejects.toThrow();
    });
});

type TUndoAlert = Alert<{ elements: { undo: ElementDescriptor<Button> } }>;
export type TTypedUndoLocator = TUndoAlert['locators']['undo'];
// @ts-expect-error save was not configured
export type TUnavailableElement = TUndoAlert['elements']['save'];
type TUndoAlertLocators = TUndoAlert['locators'];
// @ts-expect-error save was not configured
export type TUnavailableLocator = TUndoAlertLocators['save'];
