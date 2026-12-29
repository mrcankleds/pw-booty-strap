import { definePage, Tabs } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG tabs with automatic activation: four Danish composers. */
class TabsPage extends definePage({
    path: apgPath('tabs', 'tabs-automatic'),
    sections: {
        composers: (root) =>
            new Tabs(root.locator('.tabs'), {
                tabs: {
                    ahlefeldt: 'Maria Ahlefeldt',
                    andersen: 'Carl Andersen',
                    fonseca: 'Ida da Fonseca',
                    muller: 'Peter Müller',
                },
            }),
    },
}) {}

test.describe('APG tabs (automatic)', () => {
    test('shows the first tab and its panel', async ({ web }) => {
        const { composers } = await web.open(TabsPage);

        await composers.expectSelected('ahlefeldt');
        await composers.expectPanelText(/first female composer in Denmark/u);
    });

    test('selects a tab by click and swaps the panel', async ({ web }) => {
        const { composers } = await web.open(TabsPage);

        await composers.select('fonseca');
        await composers.expectSelected('fonseca');
        expect(await composers.selectedName()).toBe('fonseca');
        expect(await composers.isSelected('ahlefeldt')).toBe(false);
        await composers.expectPanelText(/Danish opera singer/u);
    });

    test('moves selection with the arrow keys and wraps', async ({ web }) => {
        const { composers } = await web.open(TabsPage);

        await composers.select('ahlefeldt');
        await composers.selectNext();
        await composers.expectSelected('andersen');
        await composers.selectPrevious();
        await composers.selectPrevious();
        await composers.expectSelected('muller');
    });
});
