import { checkbox, CheckboxGroup, definePage } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG checkbox: "Sandwich Condiments", four `div role=checkbox` items. */
class CheckboxPage extends definePage({
    path: apgPath('checkbox', 'checkbox'),
    sections: {
        single: { lettuce: checkbox('Lettuce') },
        condiments: (root) =>
            new CheckboxGroup(root.getByRole('group', { name: 'Sandwich Condiments' }), {
                checkboxes: {
                    lettuce: 'Lettuce',
                    tomato: 'Tomato',
                    mustard: 'Mustard',
                    sprouts: 'Sprouts',
                },
            }),
    },
}) {}

test.describe('APG checkbox', () => {
    test('reads the initial state', async ({ web }) => {
        const { condiments } = await web.open(CheckboxPage);

        expect(await condiments.checkedNames()).toEqual(['tomato']);
    });

    test('checks and unchecks items through the group', async ({ web }) => {
        const { condiments } = await web.open(CheckboxPage);

        await condiments.check('lettuce', 'sprouts');
        await condiments.uncheck('tomato');
        expect(await condiments.checkedNames()).toEqual(['lettuce', 'sprouts']);
    });

    test('drives a single checkbox element', async ({ web }) => {
        const { lettuce } = (await web.open(CheckboxPage)).single;

        await lettuce.expectUnchecked();
        await lettuce.check();
        await lettuce.expectChecked();
        await lettuce.setChecked(false);
        await lettuce.expectUnchecked();
    });

    test('toggles with the keyboard', async ({ web }) => {
        const page = await web.open(CheckboxPage);

        await page.single.lettuce.locator.focus();
        await page.page.keyboard.press('Space');
        await page.single.lettuce.expectChecked();
    });
});
