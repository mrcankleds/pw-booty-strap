import { definePage, Menu } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG menu button (actions): a button that opens a menu of four actions. */
class MenuButtonPage extends definePage({
    path: apgPath('menu-button', 'menu-button-actions'),
    sections: {
        result: { lastAction: (root) => root.locator('#action_output') },
        actions: (root) =>
            new Menu(root.locator('.menu-button-actions'), {
                trigger: 'Actions',
                items: {
                    one: 'Action 1',
                    two: 'Action 2',
                    three: 'Action 3',
                    four: 'Action 4',
                },
            }),
    },
}) {}

test.describe('APG menu button', () => {
    test('opens and closes the menu', async ({ web }) => {
        const { actions } = await web.open(MenuButtonPage);

        await actions.expectClosed();
        await actions.open();
        await actions.expectOpen();
        await actions.close();
        await actions.expectClosed();
    });

    test('chooses an item and reports it', async ({ web }) => {
        const page = await web.open(MenuButtonPage);

        await page.actions.open();
        await page.actions.select('three');
        await expect(page.result.lastAction.locator).toHaveValue('Action 3');
        await page.actions.expectClosed();
    });

    test('opens with the keyboard and focuses the first item', async ({ web }) => {
        const { actions } = await web.open(MenuButtonPage);

        await actions.openWithKeyboard();
        await expect(actions.locators.oneItem).toBeFocused();
    });
});
