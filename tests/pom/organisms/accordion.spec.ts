import { expect, test } from '@playwright/test';
import { Accordion } from '../../../src/pom/organisms/accordion/index.ts';

const SCRIPT = `
function toggle(button, single) {
  if (button.getAttribute('aria-disabled') === 'true') return;
  const open = button.getAttribute('aria-expanded') !== 'true';
  const root = button.closest('[data-testid=accordion]');
  if (open && single) {
    root.querySelectorAll('button').forEach((other) => {
      other.setAttribute('aria-expanded', 'false');
      const id = other.getAttribute('aria-controls');
      if (id) document.getElementById(id).hidden = true;
    });
  }
  button.setAttribute('aria-expanded', String(open));
  const id = button.getAttribute('aria-controls');
  if (id) document.getElementById(id).hidden = !open;
}`;

function html(options: { single?: boolean; disabled?: boolean; controls?: boolean } = {}): string {
    const { single = false, disabled = false, controls = true } = options;
    const header = (id: string, title: string, extra = ''): string =>
        `<h3><button aria-expanded="false" ${controls ? `aria-controls="p-${id}"` : ''} ${extra}
          onclick="toggle(this, ${String(single)})">${title}</button></h3>
         <div id="${controls ? `p-${id}` : ''}" data-panel="${id}" role="region" hidden>${title} text</div>`;
    return `<script>${SCRIPT}</script>
      <section data-testid="accordion">
        ${header('shipping', 'Shipping')}
        ${header('returns', 'Returns')}
        ${header('sizing', 'Sizing', disabled ? 'aria-disabled="true"' : '')}
      </section>`;
}

const ITEMS = { shipping: 'Shipping', returns: 'Returns', sizing: 'Sizing' } as const;

test.describe('Accordion', () => {
    test('exposes typed headers and trigger locators', async ({ page }) => {
        await page.setContent(html());
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await expect(accordion.locators.shippingTrigger).toHaveText('Shipping');
        await accordion.items.returns.expectCollapsed();
    });

    test('expands, collapses and toggles items in a multi-expand accordion', async ({ page }) => {
        await page.setContent(html());
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await accordion.expand('shipping');
        await accordion.expand('returns');
        expect(await accordion.expanded()).toEqual(['shipping', 'returns']);
        await accordion.expectOnlyExpanded(['shipping', 'returns']);
        expect(await accordion.isExpanded('sizing')).toBe(false);

        await accordion.collapse('shipping');
        await accordion.expectCollapsed('shipping');
        await accordion.toggle('shipping');
        await accordion.expectExpanded('shipping');

        await accordion.collapseAll();
        await accordion.expectOnlyExpanded([]);
        await accordion.expandAll();
        await accordion.expectOnlyExpanded(['shipping', 'returns', 'sizing']);
    });

    test('closes the other item in a single-expand accordion', async ({ page }) => {
        await page.setContent(html({ single: true }));
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await accordion.expand('shipping');
        await accordion.expectOnlyExpanded('shipping');
        await accordion.expand('returns');
        await accordion.expectOnlyExpanded('returns');
        await expect(accordion.expectOnlyExpanded(['shipping', 'returns'])).rejects.toThrow();
    });

    test('finds the panel through aria-controls', async ({ page }) => {
        await page.setContent(html());
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await accordion.expand('returns');
        await accordion.expectPanelText('returns', 'Returns text');
        await (await accordion.panel('returns')).expectVisible();
        await (await accordion.panel('shipping')).expectHidden();
    });

    test('escapes ids that need quoting in aria-controls', async ({ page }) => {
        await page.setContent(`<section data-testid="accordion">
            <button aria-expanded="true" aria-controls='a "b" c.d'>One</button>
            <div id='a "b" c.d'>Odd id</div></section>`);
        const accordion = new Accordion(page.getByTestId('accordion'), { items: { one: 'One' } });

        await accordion.expectPanelText('one', 'Odd id');
    });

    test('uses a panels override when headers have no aria-controls', async ({ page }) => {
        await page.setContent(html({ controls: false }));
        const accordion = new Accordion(page.getByTestId('accordion'), {
            items: ITEMS,
            panels: { shipping: (root) => root.locator('[data-panel=shipping]') },
        });

        await accordion.expand('shipping');
        await accordion.expectPanelText('shipping', 'Shipping text');
    });

    test('throws a clear error when an item has no panel', async ({ page }) => {
        await page.setContent(html({ controls: false }));
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await expect(accordion.panel('returns')).rejects.toThrow(
            'Accordion item "returns" has no panel: its header has no aria-controls. Add a panels.returns entry',
        );
    });

    test('leaves a disabled header collapsed', async ({ page }) => {
        await page.setContent(html({ disabled: true }));
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await accordion.expectCollapsed('sizing');
        await expect(accordion.locators.sizingTrigger).toHaveAttribute('aria-disabled', 'true');
    });

    test('rejects a panels entry for an unknown item', async ({ page }) => {
        await page.setContent(html());

        expect(
            () =>
                new Accordion(page.getByTestId('accordion'), {
                    items: { shipping: 'Shipping' },
                    panels: { missing: page.locator('div') },
                }),
        ).toThrow('Accordion panels.missing does not match any item in items.');
    });

    test('matches part of a panel, with an exact twin', async ({ page }) => {
        await page.setContent(html());
        const accordion = new Accordion(page.getByTestId('accordion'), {
            items: { returns: /^return/iu },
            panels: { returns: (root) => root.locator('[data-panel=returns]') },
        });

        await accordion.expand('returns');
        await accordion.expectOnlyExpanded('returns');
        await accordion.expectPanelText('returns', 'turns te');
        await accordion.expectExactPanelText('returns', 'Returns text');
        await expect(
            accordion.expectExactPanelText('returns', 'turns te', { timeout: 200 }),
        ).rejects.toThrow();
    });

    test('expects exactly the given items, and needs the accordion', async ({ page }) => {
        await page.setContent(html());
        const root = page.getByTestId('accordion');
        const accordion = new Accordion(root, { items: ITEMS });
        const quick = { timeout: 200 };

        await accordion.expand('shipping');
        await accordion.expand('returns');
        await accordion.expectOnlyExpanded(['returns', 'shipping']);
        await expect(accordion.expectOnlyExpanded('shipping', quick)).rejects.toThrow();
        await expect(accordion.expectOnlyExpanded('nope' as 'sizing', quick)).rejects.toThrow(
            'Accordion has no item "nope".',
        );

        const missing = new Accordion(page.getByTestId('missing'), {
            items: ITEMS,
        });
        await expect(missing.expectOnlyExpanded([], quick)).rejects.toThrow(
            /Accordion is not on the page/u,
        );
    });

    test('exposes extra elements and rejects duplicate locator names', async ({ page }) => {
        await page.setContent(html());
        const root = page.getByTestId('accordion');
        const accordion = new Accordion(root, {
            items: { shipping: 'Shipping' },
            elements: { note: (scope) => scope.locator('[data-panel=returns]') },
        });
        await expect(accordion.locators.note).toHaveCount(1);
        await accordion.elements.note.expectHidden();

        expect(
            () =>
                new Accordion(root, {
                    items: { shipping: 'Shipping' },
                    elements: { shippingTrigger: root },
                }),
        ).toThrow('Accordion locator "shippingTrigger" is defined more than once');
    });
});

export type TTypedTrigger = Accordion<{
    items: { shipping: string };
}>['locators']['shippingTrigger'];

// @ts-expect-error returns was not configured
export type TUnavailableItem = Accordion<{ items: { shipping: string } }>['items']['returns'];

export async function compileTimeChecks(
    accordion: Accordion<{ items: { shipping: string } }>,
): Promise<void> {
    // @ts-expect-error returns was not configured
    await accordion.expand('returns');
}

// @ts-expect-error items are required
export const noItems = (): unknown => new Accordion(null as never, {});

export const missingElements = (): unknown =>
    // @ts-expect-error declared elements must be supplied
    new Accordion<{ items: { a: string }; elements: { x: never } }>(null as never, {
        items: { a: 'A' },
    });

test.describe('accordion whole-component actions', () => {
    test('expandAll rejects on a single-expand accordion', async ({ page }) => {
        await page.setContent(html({ single: true }));
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await expect(accordion.expandAll()).rejects.toThrow();
    });

    test('collapseAll waits for items that render late', async ({ page }) => {
        await page.setContent(`<div data-testid="accordion"></div><script>setTimeout(() => {
            document.querySelector('div').innerHTML =
                '<button aria-expanded="true" onclick="this.setAttribute(&quot;aria-expanded&quot;, &quot;false&quot;)">Shipping</button>';
        }, 300);</script>`);
        const accordion = new Accordion(page.getByTestId('accordion'), {
            items: { shipping: 'Shipping' },
        });

        await accordion.collapseAll();
        await accordion.expectCollapsed('shipping', { timeout: 1 });
    });

    test('collapseAll fails when no item appears', async ({ page }) => {
        await page.setContent('<div data-testid="accordion"></div>');
        const accordion = new Accordion(page.getByTestId('accordion'), { items: ITEMS });

        await expect(accordion.collapseAll()).rejects.toThrow('nothing to collapse');
    });
});
