import { definePage, TreeView } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG tree view used for navigation: a university site map with two levels of sub-trees. */
class TreePage extends definePage({
    path: apgPath('treeview', 'treeview-navigation'),
    sections: {
        siteMap: (root) =>
            new TreeView(root.getByRole('tree', { name: 'Mythical University' }), {
                items: {
                    home: 'Home',
                    // `aria-owns` repeats an expanded parent's label in its name ("About About"),
                    // so parents use locators, as the TreeView documentation says to.
                    about: (tree) => tree.getByRole('treeitem', { name: /^About( About)?$/u }),
                    overview: 'Overview',
                    facts: (tree) => tree.getByRole('treeitem', { name: /^Facts( Facts)?$/u }),
                    history: 'History',
                },
                // Clicking a link follows it; only its arrow expands it.
                toggle: (item) => item.locator('span.icon'),
            }),
    },
}) {}

test.describe('APG tree view (navigation)', () => {
    test('starts collapsed, with leaves recognised', async ({ web }) => {
        const { siteMap } = await web.open(TreePage);

        await siteMap.expectCollapsed('about');
        expect(await siteMap.items.home.isLeaf()).toBe(true);
        expect(await siteMap.expanded()).toEqual([]);
    });

    test('expands and collapses a parent', async ({ web }) => {
        const { siteMap } = await web.open(TreePage);

        await siteMap.expand('about');
        await siteMap.expectExpanded('about');
        await expect(siteMap.locators.overviewItem).toBeVisible();
        await siteMap.collapse('about');
        await siteMap.expectCollapsed('about');
        await expect(siteMap.locators.overviewItem).toBeHidden();
    });

    test('expands a nested path and lists what is open', async ({ web }) => {
        const { siteMap } = await web.open(TreePage);

        await siteMap.expandPath('about', 'facts');
        expect(await siteMap.expanded()).toEqual(['about', 'facts']);
        await expect(siteMap.locators.historyItem).toBeVisible();
        await siteMap.collapseAll();
        expect(await siteMap.expanded()).toEqual([]);
    });

    test('toggles with the keyboard', async ({ web }) => {
        const page = await web.open(TreePage);
        const { siteMap } = page;

        await siteMap.locators.aboutItem.focus();
        await page.page.keyboard.press('ArrowRight');
        await siteMap.expectExpanded('about');
        await page.page.keyboard.press('ArrowLeft');
        await siteMap.expectCollapsed('about');
    });
});
