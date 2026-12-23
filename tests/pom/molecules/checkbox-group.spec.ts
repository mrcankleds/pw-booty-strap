import { expect, test, type Locator } from '@playwright/test';
import { CheckboxGroup } from '../../../src/pom/molecules/checkbox-group/index.ts';

const NATIVE = `
<fieldset data-testid="toppings">
  <legend>Toppings</legend>
  <label><input type="checkbox" checked> Cheese</label>
  <label><input type="checkbox"> Olives</label>
  <label><input type="checkbox"> Ham</label>
  <button id="outside">Outside</button>
</fieldset>`;

const ARIA = `
<div role="group" data-testid="toppings" aria-label="Toppings">
  <div role="checkbox" aria-checked="false" tabindex="0" id="c">Cheese</div>
  <div role="checkbox" aria-checked="false" tabindex="0" id="o">Olives</div>
  <div role="checkbox" aria-checked="false" tabindex="0" id="h">Ham</div>
</div>
<script>
  for (const box of document.querySelectorAll('[role=checkbox]')) {
    box.addEventListener('click', () => {
      box.setAttribute('aria-checked', String(box.getAttribute('aria-checked') !== 'true'));
    });
  }
</script>`;

function create(root: Locator): CheckboxGroup<{
    checkboxes: { cheese: string; olives: string; ham: string };
}> {
    return new CheckboxGroup(root, {
        checkboxes: { cheese: 'Cheese', olives: 'Olives', ham: 'Ham' },
    });
}

test.describe('checkbox group component', () => {
    for (const [label, markup] of [
        ['native', NATIVE],
        ['ARIA', ARIA],
    ] as const) {
        test(`checks, unchecks and sets exact state (${label})`, async ({ page }) => {
            await page.setContent(markup);
            const group = create(page.getByTestId('toppings'));

            await group.setChecked([]);
            await group.expectChecked([]);
            await group.check('olives', 'ham');
            await group.expectChecked(['olives', 'ham']);
            expect(await group.checkedNames()).toEqual(['olives', 'ham']);
            await group.uncheck('olives');
            expect(await group.checkedNames()).toEqual(['ham']);
            await group.setChecked(['cheese', 'olives']);
            await group.expectChecked(['cheese', 'olives']);
            expect(await group.checkedNames()).toEqual(['cheese', 'olives']);
            await expect(group.locators.hamCheckbox).not.toBeChecked();
        });
    }

    test('expectChecked fails when the set differs', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = create(page.getByTestId('toppings'));

        await expect(group.expectChecked(['cheese', 'ham'])).rejects.toThrow();
    });

    test('expectChecked fails when the group is not on the page', async ({ page }) => {
        await page.setContent('<p>Nothing here</p>');
        const group = create(page.getByTestId('toppings'));

        await expect(group.expectChecked([], { timeout: 200 })).rejects.toThrow(
            /CheckboxGroup is not on the page/u,
        );
    });

    test('expectChecked takes one name, exactly', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = create(page.getByTestId('toppings'));

        await group.expectChecked('cheese');
        await group.check('ham');
        await expect(group.expectChecked('cheese', { timeout: 200 })).rejects.toThrow(
            /only the given checkboxes/u,
        );
    });

    test('accepts a regular expression as a name', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = new CheckboxGroup(page.getByTestId('toppings'), {
            checkboxes: { cheese: /chee/iu, ham: 'Ham' },
        });

        await group.expectChecked('cheese');
    });

    test('supports extra elements and infers an unannotated nested resolver', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = new CheckboxGroup(page.getByTestId('toppings'), {
            checkboxes: { cheese: (root) => root.getByRole('checkbox', { name: 'Cheese' }) },
            elements: { outside: (root) => root.locator('#outside') },
        });

        await group.elements.outside.expectVisible();
        await expect(group.locators.outside).toHaveText('Outside');
        await group.expectChecked(['cheese']);
    });

    test('rejects colliding locator names', async ({ page }) => {
        await page.setContent(NATIVE);
        expect(
            () =>
                new CheckboxGroup(page.getByTestId('toppings'), {
                    checkboxes: { cheese: 'Cheese' },
                    elements: { cheeseCheckbox: (r) => r.locator('input') },
                }),
        ).toThrow(/locator "cheeseCheckbox" is defined more than once/);
    });

    test.describe('atomic group assertions', () => {
        const markup = (script: string): string => `
<div role="group" data-testid="toppings" aria-label="Toppings">
  <div role="checkbox" aria-checked="true" id="c">Cheese</div>
  <div role="checkbox" aria-checked="true" id="o">Olives</div>
  <div role="checkbox" aria-checked="false" id="h">Ham</div>
</div>
<script>${script}</script>`;

        test('rejects a state that never existed at one moment', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    document.getElementById('c').setAttribute('aria-checked', 'false');
                    document.getElementById('o').setAttribute('aria-checked', 'false');
                }, 300);`),
            );
            const group = create(page.getByTestId('toppings'));

            await expect(group.expectChecked(['cheese'])).rejects.toThrow();
        });

        test('passes once the exact set is reached through real transitions', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    document.getElementById('o').setAttribute('aria-checked', 'false');
                }, 300);`),
            );
            const group = create(page.getByTestId('toppings'));

            await group.expectChecked(['cheese']);
        });

        test('passes for the empty set once everything is cleared', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    for (const box of document.querySelectorAll('[role=checkbox]')) {
                        box.setAttribute('aria-checked', 'false');
                    }
                }, 300);`),
            );
            const group = create(page.getByTestId('toppings'));

            await group.expectChecked([]);
        });
    });
});

export type TTypedLocator = CheckboxGroup<{
    checkboxes: { cheese: string };
}>['locators']['cheeseCheckbox'];
// @ts-expect-error ham was not configured
export type TUnavailable = CheckboxGroup<{ checkboxes: { cheese: string } }>['checkboxes']['ham'];
export function missingCheckboxes(root: Locator): unknown {
    // @ts-expect-error checkboxes is required
    return new CheckboxGroup(root, {});
}
