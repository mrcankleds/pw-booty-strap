import { Accordion, definePage } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG accordion example: a personal-information form in three collapsible sections. */
class AccordionPage extends definePage({
    path: apgPath('accordion', 'accordion'),
    sections: {
        address: (root) =>
            new Accordion(root.locator('#accordionGroup'), {
                items: {
                    personal: 'Personal Information',
                    billing: 'Billing Address',
                    shipping: 'Shipping Address',
                },
            }),
    },
}) {}

test.describe('APG accordion', () => {
    test('starts with the first section open', async ({ web }) => {
        const { address } = await web.open(AccordionPage);

        await address.expectOnlyExpanded('personal');
    });

    test('expands, collapses and reveals the panel content', async ({ web }) => {
        const { address } = await web.open(AccordionPage);

        await address.expand('billing');
        await address.expectExpanded('billing');
        await address.expectOnlyExpanded(['personal', 'billing']);
        await expect((await address.panel('billing')).locator).toBeVisible();

        await address.collapse('personal');
        await address.expectCollapsed('personal');
        expect(await address.expanded()).toEqual(['billing']);
    });

    test('toggles with the keyboard', async ({ web }) => {
        const { address } = await web.open(AccordionPage);

        await address.locators.shippingTrigger.focus();
        await web.page.keyboard.press('Enter');
        await address.expectExpanded('shipping');
        await web.page.keyboard.press('Space');
        await address.expectCollapsed('shipping');
    });
});
