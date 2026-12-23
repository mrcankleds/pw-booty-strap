import { expect, test, type Locator } from '@playwright/test';
import { textInput } from '../../../src/pom/atoms/index.ts';
import { Combobox } from '../../../src/pom/molecules/combobox/index.ts';

/** An editable combobox with a filtering listbox portalled to the end of the body. */
const COMBOBOX = `
<div data-testid="fruit"><input role="combobox" aria-label="Fruit" aria-expanded="false" aria-controls="lb" aria-autocomplete="list" /></div>
<script>
  const input = document.querySelector('input');
  const lb = document.createElement('ul');
  lb.id = 'lb'; lb.setAttribute('role', 'listbox'); lb.setAttribute('aria-label', 'Fruits'); lb.hidden = true;
  document.body.append(lb);
  const fruits = ['Apple', 'Apricot', 'Banana'];
  function set(open) { lb.hidden = !open; input.setAttribute('aria-expanded', String(open)); }
  function render() {
    lb.replaceChildren();
    for (const f of fruits.filter((x) => x.toLowerCase().includes(input.value.toLowerCase()))) {
      const li = document.createElement('li');
      li.setAttribute('role', 'option'); li.textContent = f;
      li.addEventListener('click', () => { input.value = f; set(false); });
      lb.append(li);
    }
  }
  input.addEventListener('input', () => { render(); set(true); });
  input.addEventListener('click', () => { render(); set(true); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
</script>`;

test.describe('combobox component', () => {
    test('searches, filters and selects a named option', async ({ page }) => {
        await page.setContent(COMBOBOX);
        const fruit = new Combobox(page.getByTestId('fruit'), {
            options: { apple: 'Apple', apricot: 'Apricot', banana: 'Banana' },
        });
        await fruit.expectClosed();
        await fruit.search('ap');
        await fruit.expectOptionCount(2);
        await fruit.expectOptions(['apple', 'apricot']);
        await fruit.select('apricot');
        await fruit.expectValue('Apricot');
        await fruit.expectClosed();
        expect(await fruit.isOpen()).toBe(false);
    });

    test('types key by key, closes with Escape and selects by text', async ({ page }) => {
        await page.setContent(COMBOBOX);
        const fruit = new Combobox(page.getByTestId('fruit'));
        await fruit.type('ban');
        await fruit.close();
        await fruit.expectClosed();
        await fruit.open();
        await fruit.selectText('Banana');
        await fruit.expectValue('Banana');
    });

    test('searches comboboxes that filter on key events, replacing the old text', async ({
        page,
    }) => {
        await page.setContent(`
<div data-testid="keyed">
  <input role="combobox" aria-label="Fruit" aria-expanded="false" aria-controls="keyed-lb" value="old" />
  <ul id="keyed-lb" role="listbox" hidden><li role="option">Apricot</li></ul>
</div>
<script>
  const input = document.querySelector('input');
  input.addEventListener('keyup', () => {
    input.setAttribute('aria-expanded', 'true');
    document.querySelector('ul').hidden = false;
  });
</script>`);
        const fruit = new Combobox(page.getByTestId('keyed'), {});
        await fruit.search('ap');
        await fruit.expectValue('ap');
        await fruit.expectOpen();
    });

    test('searches a combobox that closes when nothing matches', async ({ page }) => {
        await page.setContent(
            COMBOBOX.replace(
                'render(); set(true); });',
                'render(); set(lb.childElementCount > 0); });',
            ),
        );
        const fruit = new Combobox(page.getByTestId('fruit'), { options: { apple: 'Apple' } });

        await fruit.search('zzz');
        await fruit.expectClosed();
        await fruit.type('z');
        await fruit.expectValue('zzzz');
    });

    test('waits for a listbox that opens late after a search', async ({ page }) => {
        await page.setContent(
            COMBOBOX.replace(
                'render(); set(true); });',
                'setTimeout(() => { render(); set(true); }, 300); });',
            ),
        );
        const fruit = new Combobox(page.getByTestId('fruit'), { options: { banana: 'Banana' } });

        await fruit.search('ban');
        await fruit.expectOptions(['banana']);
        await fruit.search('ban');
        await fruit.select('banana');
        await fruit.expectValue('Banana');
    });

    test('resolves unannotated option resolvers', async ({ page }) => {
        await page.setContent(COMBOBOX);
        const fruit = new Combobox(page.getByTestId('fruit'), {
            options: { banana: (listbox) => listbox.getByRole('option', { name: 'Banana' }) },
        });
        await fruit.select('banana');
        await fruit.expectValue('Banana');
        await expect(fruit.locators.bananaOption).toBeHidden();
    });
});

test.describe('combobox names, parts and missing widgets', () => {
    test('accepts regular-expression names and resolver parts', async ({ page }) => {
        await page.setContent(COMBOBOX);
        const fruit = new Combobox(page.getByTestId('fruit'), {
            input: (root) => root.locator('input'),
            listbox: (root) => root.page().locator('#lb'),
            options: { banana: /nan/ },
        });
        await fruit.select('banana');
        await fruit.expectValue('Banana', { timeout: 1000 });
        await fruit.search('');
        await fruit.selectText(/^Apr/);
        await fruit.expectValue('Apricot');
    });

    test('option assertions fail when the listbox is missing', async ({ page }) => {
        await page.setContent('<div data-testid="fruit"><input role="combobox" /></div>');
        const fruit = new Combobox(page.getByTestId('fruit'));
        await expect(fruit.expectOptionCount(0, { timeout: 200 })).rejects.toThrow(
            /listbox is not on the page/,
        );
        await expect(fruit.expectOptions([], { timeout: 200 })).rejects.toThrow(
            /listbox is not on the page/,
        );
    });
});

/** Never called: these only prove at compile time that declared maps are required and typed. */
export function typeChecks(root: Locator): unknown {
    // @ts-expect-error the declared options map is missing
    const missing = new Combobox<{ options: { apple: string } }>(root, {});
    const ok = new Combobox(root, { options: { apple: 'Apple' } });
    const bare = new Combobox(root);
    // @ts-expect-error nothing is configured
    discard(bare.options.apple);
    return [missing, ok.locators.appleOption];
}

type TAppleOnly = Combobox<{ options: { apple: string } }>['locators'];
// @ts-expect-error banana was not configured
export type TUnavailableOption = TAppleOnly['bananaOption'];

test.describe('combobox elements', () => {
    test('exposes typed elements scoped to the root', async ({ page }) => {
        await page.setContent(COMBOBOX);
        const fruit = new Combobox(page.getByTestId('fruit'), {
            options: { apple: 'Apple' },
            elements: {
                field: textInput((root) => root.locator('input')),
                wrapper: (root) => root.locator('input'),
            },
        });

        await fruit.elements.field.expectEmpty();
        await fruit.elements.wrapper.expectVisible();
        await expect(fruit.locators.field).toBeVisible();
        await expect(fruit.locators.wrapper).toBeVisible();
        await fruit.search('app');
        await fruit.select('apple');
        await fruit.expectValue('Apple');
    });

    test('throws when a name clashes with an existing locator', async ({ page }) => {
        await page.setContent(COMBOBOX);
        const root = page.getByTestId('fruit');
        expect(
            () => new Combobox(root, { elements: { input: (scope) => scope.locator('input') } }),
        ).toThrow(/input/);
        expect(
            () =>
                new Combobox(root, {
                    options: { apple: 'Apple' },
                    elements: { appleOption: (scope) => scope.locator('input') },
                }),
        ).toThrow(/appleOption/);
    });
});

/** Consumes a value so a type-only check has a use for it. */
function discard(...values: readonly unknown[]): number {
    return values.length;
}

/** Never called: it only proves unknown names and missing declared maps fail to compile. */
export function typedComboboxMaps(root: Locator): unknown {
    const combobox = new Combobox(root, {
        elements: { wrapper: (scope) => scope.locator('div') },
    });
    // @ts-expect-error `nope` is not a configured element
    discard(combobox.elements.nope);
    // @ts-expect-error the declared elements map is missing
    return new Combobox<{ options: { apple: string }; elements: { field: Locator } }>(root, {
        options: { apple: 'Apple' },
    });
}
