import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { Popover, type IPopoverConfig } from '../../../src/pom/organisms/popover/index.ts';

const HTML = `
<style>[hidden] { display: none !important; }</style>
<button id="t" aria-expanded="false" aria-controls="p">Filters</button>
<section id="p" role="region" aria-label="Filter options" hidden>
  <p>Pick filters</p>
  <button id="apply" onclick="document.body.dataset.applied = 'true'">Apply</button>
  <button id="x" onclick="setOpen(false)">Close</button>
</section>
<script>
  const t = document.getElementById('t');
  const p = document.getElementById('p');
  function setOpen(open) { p.hidden = !open; t.setAttribute('aria-expanded', String(open)); }
  t.onclick = () => setOpen(p.hidden);
  document.onkeydown = (e) => { if (e.key === 'Escape') setOpen(false); };
</script>`;

test.describe('popover component', () => {
    test('opens, toggles and closes with the close button', async ({ page }) => {
        await page.setContent(HTML);
        const popover = new Popover(page.getByRole('region', { name: 'Filter options' }), {
            trigger: 'Filters',
            closeButton: 'Close',
            elements: {
                hint: (root) => root.getByText('Pick filters'),
                apply: button('Apply'),
            },
        });

        await popover.expectClosed();
        await popover.expectTriggerCollapsed();
        await popover.open();
        await popover.open();
        await popover.expectTriggerExpanded();
        await popover.elements.hint.expectVisible();
        await popover.elements.apply.click();
        await expect(page.locator('body')).toHaveAttribute('data-applied', 'true');
        expect(popover.locators.closeButton).toBeDefined();
        await popover.close();
        await popover.expectTriggerCollapsed();
        await popover.toggle();
        expect(await popover.isOpen()).toBe(true);
        await popover.toggle();
        expect(await popover.isClosed()).toBe(true);
    });

    test('closes with Escape when no close button is configured', async ({ page }) => {
        await page.setContent(HTML);
        const popover = new Popover(page.getByRole('region', { name: 'Filter options' }), {
            trigger: page.getByRole('button', { name: 'Filters' }),
        });
        await popover.open();
        await popover.close();
        expect(popover.locators.closeButton).toBeUndefined();
    });

    test('rejects an element that reuses a locator name', async ({ page }) => {
        await page.setContent(HTML);
        expect(
            () =>
                new Popover(page.getByRole('region'), {
                    trigger: 'Filters',
                    closeButton: 'Close',
                    elements: { closeButton: button('Close') },
                }),
        ).toThrow(/closeButton/);
    });
});

// A declared map must be supplied.
// @ts-expect-error elements were declared but not passed
export const MISSING_ELEMENTS: ConstructorParameters<
    typeof Popover<{ trigger: string; elements: { a: ElementDescriptor<Button> } }>
>[1] = {
    trigger: 'Filters',
};
// @ts-expect-error trigger is required
export const MISSING_TRIGGER: ConstructorParameters<typeof Popover<IPopoverConfig>>[1] = {};
type TCancelPopover = Popover<{ trigger: string; elements: { cancel: ElementDescriptor<Button> } }>;
// @ts-expect-error save was not configured
export type TUnavailableElement = TCancelPopover['elements']['save'];

/** Records any key press, to show that closing a closed popover presses nothing. */
const KEY_RECORDER = `<script>
  document.addEventListener('keydown', () => { document.body.dataset.pressed = 'true'; });
</script>`;

test.describe('closing a popover', () => {
    for (const [label, controls] of [
        ['with', { closeButton: 'Close' }],
        ['without', {}],
    ] as const) {
        test(`does nothing when already closed, ${label} a close button`, async ({ page }) => {
            await page.setContent(HTML + KEY_RECORDER);
            const popover = new Popover(page.getByRole('region', { name: /Filter/u }), {
                trigger: /^Filt/u,
                ...controls,
            });

            await popover.close();

            await expect(page.locator('body')).not.toHaveAttribute('data-pressed', 'true');
            await popover.expectClosed();
        });
    }
});
