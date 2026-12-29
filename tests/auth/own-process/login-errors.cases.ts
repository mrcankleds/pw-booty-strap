// Tests whose UI login always fails. Run by `login-errors.spec.ts`, never on their own.

import { test as base, type Page } from '@playwright/test';
import { defineIdentities, uiLogin, withIdentities } from '../../../src/auth/index.ts';

/** Shows a login form, without a server. */
async function openForm(page: Page): Promise<void> {
    await page.setContent('<label>Password <input></label><label>Locked <input disabled></label>');
}

const IDENTITIES = defineIdentities(
    {
        wrongLocator: {
            storageState: uiLogin(async ({ page }) => {
                await openForm(page);
                await page.getByLabel('Password').fill('TYPED-SECRET');
                await page.getByRole('button', { name: 'Missing button' }).click();
            }),
        },
        lateLocator: {
            storageState: uiLogin(async ({ page }) => {
                await openForm(page);
                await page.waitForTimeout(1_500);
                await page.getByRole('button', { name: 'Late button' }).click();
            }),
        },
        lockedField: {
            storageState: uiLogin(async ({ page }) => {
                await openForm(page);
                await page.getByLabel('Locked').fill('TYPED-SECRET');
            }),
        },
        endless: {
            storageState: uiLogin(async () => Promise.withResolvers<undefined>().promise),
        },
    },
    { directory: process.env['LOGIN_ERRORS_DIRECTORY'] ?? 'login-errors-auth' },
);

const test = withIdentities(base, IDENTITIES);

for (const identity of ['wrongLocator', 'lateLocator', 'lockedField', 'endless'] as const) {
    test.describe(identity, () => {
        test.use({ identity: { ui: identity } });

        test(identity, async ({ page }) => {
            await page.goto('about:blank');
        });
    });
}
