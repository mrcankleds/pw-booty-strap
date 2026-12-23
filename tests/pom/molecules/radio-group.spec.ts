import { expect, test, type Locator } from '@playwright/test';
import { RadioGroup } from '../../../src/pom/molecules/radio-group/index.ts';

const NATIVE = `
<fieldset role="radiogroup" data-testid="delivery">
  <legend>Delivery</legend>
  <label><input type="radio" name="d" checked> Standard</label>
  <label><input type="radio" name="d"> Express</label>
  <label><input type="radio" name="d"> Pickup</label>
  <button id="outside">Outside</button>
</fieldset>`;

const NONE = NATIVE.replace(' checked', '');

const ARIA = `
<div role="radiogroup" data-testid="delivery" aria-label="Delivery">
  <div role="radio" aria-checked="false" tabindex="0">Standard</div>
  <div role="radio" aria-checked="false" tabindex="-1">Express</div>
</div>
<script>
  const radios = [...document.querySelectorAll('[role=radio]')];
  for (const radio of radios) {
    radio.addEventListener('click', () => {
      for (const r of radios) r.setAttribute('aria-checked', String(r === radio));
    });
  }
</script>`;

function create(root: Locator): RadioGroup<{
    radios: { standard: string; express: string; pickup: string };
}> {
    return new RadioGroup(root, {
        radios: { standard: 'Standard', express: 'Express', pickup: 'Pickup' },
    });
}

test.describe('radio group component', () => {
    test('selects, reads and asserts selection (native)', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = create(page.getByTestId('delivery'));

        await group.expectSelected('standard');
        expect(await group.selectedName()).toBe('standard');
        await group.select('express');
        await group.expectSelected('express');
        expect(await group.selectedName()).toBe('express');
        await expect(group.locators.expressRadio).toBeChecked();
    });

    test('reports no selection', async ({ page }) => {
        await page.setContent(NONE);
        const group = create(page.getByTestId('delivery'));

        await group.expectNoneSelected();
        expect(await group.selectedName()).toBeUndefined();
        await expect(group.selectNext()).rejects.toThrow(/no selected/);
    });

    test('selects in ARIA markup', async ({ page }) => {
        await page.setContent(ARIA);
        const group = new RadioGroup(page.getByTestId('delivery'), {
            radios: { standard: 'Standard', express: 'Express' },
        });

        await group.select('express');
        await group.expectSelected('express');
        expect(await group.selectedName()).toBe('express');
    });

    test('moves selection with arrow keys', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = create(page.getByTestId('delivery'));

        await group.selectNext();
        await group.expectSelected('express');
        await group.selectNext();
        await group.expectSelected('pickup');
        await group.selectPrevious();
        await group.expectSelected('express');
    });

    test('expectSelected fails when another radio is selected', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = create(page.getByTestId('delivery'));

        await expect(group.expectSelected('express')).rejects.toThrow();
    });

    test('assertions fail when the group is not on the page', async ({ page }) => {
        await page.setContent('<p>Nothing here</p>');
        const group = create(page.getByTestId('delivery'));
        const soon = { timeout: 200 };

        await expect(group.expectNoneSelected(soon)).rejects.toThrow(/RadioGroup is not on the/u);
        await expect(group.expectSelected([], soon)).rejects.toThrow(/RadioGroup is not on the/u);
    });

    test('expectSelected takes a name or an exact list', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = create(page.getByTestId('delivery'));

        await group.expectSelected(['standard']);
        await expect(
            group.expectSelected(['standard', 'express'], { timeout: 200 }),
        ).rejects.toThrow(/only the given radios/u);
    });

    test('accepts a regular expression as a name', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = new RadioGroup(page.getByTestId('delivery'), {
            radios: { express: /^expr/iu, standard: 'Standard' },
        });

        await group.select('express');
        await group.expectSelected('express');
    });

    test('supports extra elements and infers an unannotated nested resolver', async ({ page }) => {
        await page.setContent(NATIVE);
        const group = new RadioGroup(page.getByTestId('delivery'), {
            radios: { standard: (root) => root.getByRole('radio', { name: 'Standard' }) },
            elements: { outside: (root) => root.locator('#outside') },
        });

        await group.elements.outside.expectVisible();
        await expect(group.locators.outside).toHaveText('Outside');
        await group.expectSelected('standard');
    });

    test('rejects colliding locator names', async ({ page }) => {
        await page.setContent(NATIVE);
        expect(
            () =>
                new RadioGroup(page.getByTestId('delivery'), {
                    radios: { standard: 'Standard' },
                    elements: { standardRadio: (r) => r.locator('input') },
                }),
        ).toThrow(/locator "standardRadio" is defined more than once/);
    });

    test.describe('atomic group assertions', () => {
        const markup = (script: string): string => `
<div role="radiogroup" data-testid="delivery" aria-label="Delivery">
  <div role="radio" aria-checked="true" id="s">Standard</div>
  <div role="radio" aria-checked="true" id="e">Express</div>
  <div role="radio" aria-checked="false" id="p">Pickup</div>
</div>
<script>${script}</script>`;

        test('expectSelected rejects a state that never existed at one moment', async ({
            page,
        }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    document.getElementById('s').setAttribute('aria-checked', 'false');
                    document.getElementById('e').setAttribute('aria-checked', 'false');
                }, 300);`),
            );
            const group = create(page.getByTestId('delivery'));

            await expect(group.expectSelected('standard')).rejects.toThrow();
        });

        test('expectSelected passes once the exact selection is reached', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    document.getElementById('e').setAttribute('aria-checked', 'false');
                }, 300);`),
            );
            const group = create(page.getByTestId('delivery'));

            await group.expectSelected('standard');
        });

        test('expectNoneSelected passes once everything is cleared', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    for (const radio of document.querySelectorAll('[role=radio]')) {
                        radio.setAttribute('aria-checked', 'false');
                    }
                }, 300);`),
            );
            const group = create(page.getByTestId('delivery'));

            await group.expectNoneSelected();
        });
    });
});

export type TTypedLocator = RadioGroup<{
    radios: { standard: string };
}>['locators']['standardRadio'];
// @ts-expect-error express was not configured
export type TUnavailable = RadioGroup<{ radios: { standard: string } }>['radios']['express'];
export function missingRadios(root: Locator): unknown {
    // @ts-expect-error radios is required
    return new RadioGroup(root, {});
}
