import { definePage, toggleSwitch } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { test } from '../harness/fixtures.ts';

/** APG switch: a single "Notifications" switch made from a `div`. */
class SwitchPage extends definePage({
    path: apgPath('switch', 'switch'),
    sections: { settings: { notifications: toggleSwitch('Notifications') } },
}) {}

test.describe('APG switch', () => {
    test('starts off, turns on and off', async ({ web }) => {
        const { notifications } = (await web.open(SwitchPage)).settings;

        await notifications.expectUnchecked();
        await notifications.check();
        await notifications.expectChecked();
        await notifications.uncheck();
        await notifications.expectUnchecked();
    });

    test('toggles with the keyboard', async ({ web }) => {
        const page = await web.open(SwitchPage);
        const { notifications } = page.settings;

        await notifications.locator.focus();
        await page.page.keyboard.press('Space');
        await notifications.expectChecked();
        await page.page.keyboard.press('Enter');
        await notifications.expectUnchecked();
        await notifications.toggle();
        await notifications.expectChecked();
    });
});
