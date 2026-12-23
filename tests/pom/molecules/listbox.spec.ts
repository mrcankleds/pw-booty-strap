import { expect, test, type Locator } from '@playwright/test';
import { Listbox, type IListboxConfig } from '../../../src/pom/molecules/listbox/index.ts';

/** A single-select and a multiselectable listbox; clicking selects or toggles. */
const LISTBOXES = `
<ul role="listbox" aria-label="Sizes" id="single">
  <li role="option" aria-selected="false">Small</li>
  <li role="option" aria-selected="false">Large</li>
</ul>
<ul role="listbox" aria-label="Toppings" aria-multiselectable="true" id="multi">
  <li role="option" aria-selected="false">Cheese</li>
  <li role="option" aria-selected="false">Ham</li>
  <li role="option" aria-selected="false">Olives</li>
</ul>
<script>
  for (const o of document.querySelectorAll('#single [role=option]')) {
    o.addEventListener('click', () => {
      for (const s of o.parentElement.children) s.setAttribute('aria-selected', String(s === o));
    });
  }
  for (const o of document.querySelectorAll('#multi [role=option]')) {
    o.addEventListener('click', () =>
      o.setAttribute('aria-selected', String(o.getAttribute('aria-selected') !== 'true')));
  }
</script>`;

test.describe('listbox component', () => {
    test('selects in a single-select listbox', async ({ page }) => {
        await page.setContent(LISTBOXES);
        const sizes = new Listbox(page.getByRole('listbox', { name: 'Sizes' }), {
            options: { small: 'Small', large: (listbox) => listbox.getByText('Large') },
        });
        expect(await sizes.selectedNames()).toEqual([]);
        await sizes.select('small');
        await sizes.select('large');
        await sizes.expectSelected('large');
        await sizes.expectNotSelected('small');
        expect(await sizes.selectedNames()).toEqual(['large']);
        await expect(sizes.locators.listbox).toBeVisible();
    });

    test('selects several options of a multiselectable listbox', async ({ page }) => {
        await page.setContent(LISTBOXES);
        const toppings = new Listbox(page.getByRole('listbox', { name: 'Toppings' }), {
            options: { cheese: 'Cheese', ham: 'Ham', olives: 'Olives' },
        });
        await toppings.expectMultiselectable();
        await toppings.selectMany(['cheese', 'olives']);
        await toppings.selectMany(['cheese']);
        await toppings.expectSelected(['cheese', 'olives']);
        await toppings.expectNotSelected('ham');
        expect(await toppings.selectedNames()).toEqual(['cheese', 'olives']);
    });

    test('rejects selectMany on a single-select listbox', async ({ page }) => {
        await page.setContent(LISTBOXES);
        const sizes = new Listbox(page.getByRole('listbox', { name: 'Sizes' }), {
            options: { small: 'Small' },
        });
        await expect(sizes.selectMany(['small'])).rejects.toThrow();
    });

    test('expectSelected fails when the listbox is not on the page', async ({ page }) => {
        await page.setContent('<p>No listbox here</p>');
        const sizes = new Listbox(page.getByRole('listbox', { name: 'Sizes' }), {
            options: { small: 'Small' },
        });
        await expect(sizes.expectSelected([], { timeout: 200 })).rejects.toThrow(
            /Listbox is not on the page/u,
        );
        await expect(sizes.expectSelected('small', { timeout: 200 })).rejects.toThrow(
            /Listbox is not on the page/u,
        );
        await expect(sizes.expectNotSelected('small', { timeout: 200 })).rejects.toThrow();
    });

    test('expectSelected is exact', async ({ page }) => {
        await page.setContent(LISTBOXES);
        const toppings = new Listbox(page.getByRole('listbox', { name: 'Toppings' }), {
            options: { cheese: 'Cheese', ham: /^ham$/iu, olives: 'Olives' },
        });
        await toppings.expectSelected([]);
        await toppings.selectMany(['olives', 'ham']);
        await toppings.expectSelected(['olives', 'ham']);
        await expect(toppings.expectSelected('ham', { timeout: 200 })).rejects.toThrow(
            /Expected only the given options to be selected/u,
        );
        await expect(toppings.expectSelected([], { timeout: 200 })).rejects.toThrow();
    });

    test('expectSelected rejects a name that is not configured', async ({ page }) => {
        await page.setContent(LISTBOXES);
        // A widely typed configuration accepts any name at compile time, as plain JavaScript does.
        const config: IListboxConfig = { options: { small: 'Small', large: 'Large' } };
        const sizes = new Listbox(page.getByRole('listbox', { name: 'Sizes' }), config);
        await expect(sizes.expectSelected('smal')).rejects.toThrow(
            'Listbox has no item "smal". Configured: "small", "large".',
        );
        await expect(sizes.expectSelected(['small', 'toString'])).rejects.toThrow(/"toString"/u);
    });
});

/** Never called: these only prove at compile time that declared maps are required and typed. */
export function typeChecks(root: Locator): unknown {
    // @ts-expect-error the declared options map is missing
    const missing = new Listbox<{ options: { small: string } }>(root, {});
    const ok = new Listbox(root, { options: { small: 'Small' } });
    return [missing, ok.locators.smallOption];
}

type TSmallOnly = Listbox<{ options: { small: string } }>['locators'];
// @ts-expect-error large was not configured
export type TUnavailableOption = TSmallOnly['largeOption'];
