import { expect, test, type Locator } from '@playwright/test';
import { Tooltip } from '../../../src/pom/molecules/tooltip/index.ts';

/** A page whose tooltip shows on hover and focus, and ignores Escape. */
const WITHOUT_ESCAPE = `
<style>[hidden] { display: none !important; }</style>
<button id="t" aria-describedby="tip" style="margin: 40px">Save</button>
<div id="tip" role="tooltip" hidden>Saves your changes</div>
<script>
  const t = document.getElementById('t');
  const tip = document.getElementById('tip');
  const set = (v) => { tip.hidden = !v; };
  t.onmouseenter = () => set(true);
  t.onmouseleave = () => set(false);
  t.onfocus = () => set(true);
  t.onblur = () => set(false);
</script>`;

/** The same page, with a tooltip that Escape dismisses. */
const HTML = `${WITHOUT_ESCAPE}
<script>document.onkeydown = (e) => { if (e.key === 'Escape') set(false); };</script>`;

test.describe('tooltip component', () => {
    test('finds the tooltip from aria-describedby and shows it on hover', async ({ page }) => {
        await page.setContent(HTML);
        const tooltip = await Tooltip.forTrigger(page, { trigger: 'Save' });

        await tooltip.expectClosed();
        await tooltip.show();
        await tooltip.expectText('Saves your changes');
        expect(await tooltip.text()).toBe('Saves your changes');
        await tooltip.hide();
        expect(await tooltip.isClosed()).toBe(true);
    });

    test('shows on focus and falls back to the page-wide tooltip role', async ({ page }) => {
        await page.setContent(HTML.replace(' aria-describedby="tip"', ''));
        const tooltip = await Tooltip.forTrigger(page, {
            trigger: (root) => root.page().getByRole('button', { name: 'Save' }),
        });

        await tooltip.showByFocus();
        await expect(tooltip.locators.trigger).toBeFocused();
        await tooltip.hide();
    });

    test('hides a hover tooltip that Escape does not dismiss', async ({ page }) => {
        await page.setContent(WITHOUT_ESCAPE);
        const tooltip = new Tooltip(page.getByRole('tooltip'), { trigger: 'Save' });
        await tooltip.show();
        await tooltip.hide();
        await expect(page.getByRole('tooltip')).toBeHidden();
    });
});

test.describe('tooltip text', () => {
    test('partial and exact text, with a RegExp trigger name', async ({ page }) => {
        await page.setContent(HTML);
        const tooltip = new Tooltip(page.getByRole('tooltip'), { trigger: /^Sav/ });
        await tooltip.show();

        await tooltip.expectText('your changes');
        await tooltip.expectExactText('Saves your changes');
        await expect(tooltip.expectExactText('your changes', { timeout: 200 })).rejects.toThrow();
    });

    test('hiding a hidden tooltip leaves the dialog around it open', async ({ page }) => {
        await page.setContent(`
<dialog aria-label="Edit"><button>Save</button><div role="tooltip" hidden>Saves</div></dialog>
<script>document.querySelector('dialog').showModal();</script>`);
        const tooltip = new Tooltip(page.locator('[role=tooltip]'), { trigger: 'Save' });

        await tooltip.hide();
        await expect(page.getByRole('dialog')).toBeVisible();
    });

    for (const [delay, label] of [
        [0, 'at once'],
        [100, 'a moment later'],
    ] as const) {
        test(`hides a hover tooltip in a dialog ${label} without pressing Escape`, async ({
            page,
        }) => {
            await page.setContent(`
<style>[hidden] { display: none !important; }</style>
<dialog aria-label="Edit"><button style="margin: 40px">Save</button><div role="tooltip" hidden>Saves</div></dialog>
<script>
  const tip = document.querySelector('[role=tooltip]');
  const trigger = document.querySelector('button');
  trigger.onmouseenter = () => { tip.hidden = false; };
  trigger.onmouseleave = () => setTimeout(() => { tip.hidden = true; }, ${String(delay)});
  document.querySelector('dialog').showModal();
</script>`);
            const tooltip = new Tooltip(page.locator('[role=tooltip]'), { trigger: 'Save' });

            await tooltip.show();
            await tooltip.hide();
            await tooltip.expectClosed();
            await expect(page.getByRole('dialog')).toBeVisible();
        });
    }

    test('a missing tooltip fails its text and open assertions', async ({ page }) => {
        await page.setContent(HTML);
        const missing = new Tooltip(page.locator('#missing'), { trigger: 'Save' });

        await expect(missing.expectText('', { timeout: 200 })).rejects.toThrow();
        await expect(missing.expectExactText('', { timeout: 200 })).rejects.toThrow();
        await expect(missing.expectOpen({ timeout: 200 })).rejects.toThrow();
    });
});

test.describe('tooltip elements', () => {
    const richHtml = HTML.replace('Saves your changes', 'Saves <b>your</b> changes');

    test('exposes typed elements scoped to the tooltip root', async ({ page }) => {
        await page.setContent(richHtml);
        const tooltip = await Tooltip.forTrigger(page, {
            trigger: 'Save',
            elements: { emphasis: (root) => root.locator('b') },
        });

        await tooltip.show();
        await tooltip.elements.emphasis.expectText('your');
        await expect(tooltip.locators.emphasis).toHaveText('your');
        await expect(tooltip.locators.trigger).toHaveText('Save');
    });

    test('accepts elements through the constructor', async ({ page }) => {
        await page.setContent(richHtml);
        const tooltip = new Tooltip(page.getByRole('tooltip'), {
            trigger: 'Save',
            elements: { emphasis: page.locator('b') },
        });
        await tooltip.show();
        await tooltip.elements.emphasis.expectVisible();
    });

    test('throws when an element name clashes with the trigger', async ({ page }) => {
        await page.setContent(richHtml);
        expect(
            () =>
                new Tooltip(page.getByRole('tooltip'), {
                    trigger: 'Save',
                    elements: { trigger: (root) => root.locator('b') },
                }),
        ).toThrow(/trigger/);
    });
});

/** Consumes a value so a type-only check has a use for it. */
function discard(...values: readonly unknown[]): number {
    return values.length;
}

/** Never called: it only proves the elements map is typed and required once declared. */
export function typedTooltipElements(root: Locator): unknown {
    const tooltip = new Tooltip(root, {
        trigger: 'Save',
        elements: { emphasis: (scope) => scope.locator('b') },
    });
    // @ts-expect-error `nope` is not a configured element
    discard(tooltip.elements.nope);
    // @ts-expect-error the declared elements map is missing
    return new Tooltip<{ trigger: string; elements: { emphasis: Locator } }>(root, {
        trigger: 'Save',
    });
}
