import { expect, test, type Locator } from '@playwright/test';
import { button } from '../../../src/pom/atoms/index.ts';
import { CustomSelect, Select } from '../../../src/pom/molecules/select/index.ts';

const NATIVE = `
<label for="c">Country</label>
<select id="c"><option value="">Choose</option><option value="gb">United Kingdom</option><option value="fr">France</option></select>
<select id="m" multiple aria-label="Tags"><option value="a">Alpha</option><option value="b">Beta</option><option value="g">Gamma</option></select>`;

/** A select-only combobox whose listbox is portalled to the end of the body. */
const CUSTOM = `
<div data-testid="size"><button role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="lb">Choose size</button></div>
<script>
  const btn = document.querySelector('[role=combobox]');
  const lb = document.createElement('ul');
  lb.id = 'lb'; lb.setAttribute('role', 'listbox'); lb.hidden = true;
  for (const label of ['Small', 'Large']) {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    li.textContent = label;
    li.addEventListener('click', () => {
      for (const o of lb.children) o.setAttribute('aria-selected', String(o === li));
      btn.textContent = label;
      set(false);
    });
    lb.append(li);
  }
  document.body.append(lb);
  function set(open) { lb.hidden = !open; btn.setAttribute('aria-expanded', String(open)); }
  btn.addEventListener('click', () => set(lb.hidden));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { set(false); btn.focus(); } });
</script>`;

test.describe('select component', () => {
    test('selects, reads and asserts a native option', async ({ page }) => {
        await page.setContent(NATIVE);
        const country = new Select(page.getByLabel('Country'), {
            options: { uk: 'United Kingdom', fr: 'France' },
        });
        expect(await country.selectedName()).toBeUndefined();
        await country.select('fr');
        await country.expectSelected('fr');
        expect(await country.selectedName()).toBe('fr');
        await expect(country.locators.ukOption).toBeAttached();
    });

    test('selects several options of a multiple select', async ({ page }) => {
        await page.setContent(NATIVE);
        const tags = new Select(page.getByLabel('Tags'), {
            options: { a: 'Alpha', b: 'Beta', g: 'Gamma' },
        });
        expect(await tags.selectedName()).toBeUndefined();
        await tags.expectSelected([]);
        await tags.selectMany(['a', 'g']);
        await tags.expectSelected(['g', 'a']);
        expect(await tags.selectedNames()).toEqual(['a', 'g']);
        await expect(tags.locators.bOption).toHaveJSProperty('selected', false);
        await expect(tags.expectSelected('a', { timeout: 200 })).rejects.toThrow();
        await expect(tags.expectSelected(['a', 'b', 'g'], { timeout: 200 })).rejects.toThrow();
        await tags.selectMany([]);
        await tags.expectSelected([]);
    });

    test('expectSelected fails when the select is missing', async ({ page }) => {
        await page.setContent('<p>Nothing here</p>');
        const tags = new Select(page.getByLabel('Tags'), { options: { a: 'Alpha' } });
        await expect(tags.expectSelected([], { timeout: 200 })).rejects.toThrow(
            /Select is not on the page/,
        );
    });
});

test.describe('select option identity and exact matching', () => {
    const differing = `<select id="d" aria-label="Country"><option value="">Choose</option><option value="FR" label="France">Republic</option><option value="DE" label="Germany">Federal</option></select>`;

    test('round-trips an option whose label, text and value differ', async ({ page }) => {
        await page.setContent(differing);
        const country = new Select(page.getByLabel('Country'), {
            options: { fr: 'France', de: 'Germany' },
        });
        expect(await country.selectedName()).toBeUndefined();
        await country.select('fr');
        expect(await country.selectedName()).toBe('fr');
        await country.expectSelected('fr');
        await expect(page.getByLabel('Country')).toHaveValue('FR');
        await country.select('de');
        expect(await country.selectedName()).toBe('de');
        await country.expectSelected('de');
    });

    test('exposed option locators match options by label', async ({ page }) => {
        await page.setContent(differing);
        const country = new Select(page.getByLabel('Country'), {
            options: { fr: 'France', de: 'Germany' },
        });
        await expect(country.locators.frOption).toHaveCount(1);
        await expect(country.locators.frOption).toHaveJSProperty('value', 'FR');
        await expect(country.locators.deOption).toHaveJSProperty('value', 'DE');
    });

    test('expectSelected fails for an option that is not selected', async ({ page }) => {
        await page.setContent(differing);
        const country = new Select(page.getByLabel('Country'), {
            options: { fr: 'France', de: 'Germany' },
        });
        await country.select('fr');
        await expect(country.expectSelected('de')).rejects.toThrow();
    });

    test('custom expectSelected is exact, not a substring match', async ({ page }) => {
        await page.setContent(`
<div data-testid="city"><button role="combobox" aria-expanded="false">New York</button></div>`);
        const city = new CustomSelect(page.getByTestId('city'), {
            options: { york: 'York', newYork: 'New York' },
        });
        await city.expectSelected('newYork');
        await expect(
            expectSoonFailure(async () => city.expectSelected('york')),
        ).resolves.toBeInstanceOf(Error);
    });
});

/** Runs an assertion with a short timeout and returns the error it threw. */
async function expectSoonFailure(run: () => Promise<void>): Promise<Error> {
    try {
        await run();
    } catch (error) {
        if (error instanceof Error) {
            return error;
        }
        throw error;
    }
    throw new Error('Expected the assertion to fail, but it passed.');
}

test.describe('custom select component', () => {
    function create(root: Locator): CustomSelect<{ options: { small: string; large: string } }> {
        return new CustomSelect(root, { options: { small: 'Small', large: 'Large' } });
    }

    test('opens, selects through a portalled listbox and closes', async ({ page }) => {
        await page.setContent(CUSTOM);
        const size = create(page.getByTestId('size'));
        expect(await size.isOpen()).toBe(false);
        await size.open();
        await size.expectOpen();
        await size.close();
        await size.expectClosed();
        await size.select('large');
        await size.expectClosed();
        await size.expectSelected('large');
    });

    test('asserts selection through aria-selected for resolver options', async ({ page }) => {
        await page.setContent(CUSTOM);
        const size = new CustomSelect(page.getByTestId('size'), {
            options: { small: (listbox) => listbox.getByRole('option', { name: 'Small' }) },
        });
        await size.select('small');
        await expect(size.expectSelected('small', { timeout: 200 })).rejects.toThrow(
            /closed, so its options cannot be read\. Call open\(\) first/,
        );
        await size.open();
        await size.expectSelected('small');
    });

    test('expectSelected is exact and accepts a list', async ({ page }) => {
        await page.setContent(CUSTOM);
        const size = create(page.getByTestId('size'));
        await size.open();
        await size.expectSelected([]);
        await size.select('large');
        await size.expectSelected(['large']);
        await size.open();
        await size.expectSelected('large');
        await expect(size.expectSelected('small', { timeout: 200 })).rejects.toThrow();
        await expect(size.expectSelected(['small', 'large'], { timeout: 200 })).rejects.toThrow();
        await expect(size.expectSelected([], { timeout: 200 })).rejects.toThrow();
    });

    test('expectSelected reads the trigger for one named option', async ({ page }) => {
        await page.setContent(`
<div data-testid="size"><button role="combobox" aria-expanded="true">Large</button></div>
<ul role="listbox"><li>Loading</li></ul>`);
        const size = create(page.getByTestId('size'));
        await size.expectSelected('large');
        await expect(size.expectSelected('small', { timeout: 200 })).rejects.toThrow();
        await expect(size.expectSelected([], { timeout: 200 })).rejects.toThrow();
    });

    test('expectSelected never changes aria-expanded', async ({ page }) => {
        await page.setContent(CUSTOM);
        await page.evaluate(`
            window.changes = 0;
            new MutationObserver((records) => { window.changes += records.length; }).observe(
                document.querySelector('[role=combobox]'),
                { attributeFilter: ['aria-expanded'] },
            );
        `);
        const size = new CustomSelect(page.getByTestId('size'), {
            options: {
                small: 'Small',
                large: (listbox) => listbox.getByRole('option', { name: 'Large' }),
            },
        });
        const timeout = { timeout: 200 };
        await expect(size.expectSelected('small', timeout)).rejects.toThrow();
        await expect(size.expectSelected('large', timeout)).rejects.toThrow(/Call open\(\) first/);
        await expect(size.expectSelected([], timeout)).rejects.toThrow(/Call open\(\) first/);
        expect(await page.evaluate('window.changes')).toBe(0);
        await size.open();
        await size.expectSelected([]);
        await expect(size.expectSelected('large', timeout)).rejects.toThrow();
        expect(await page.evaluate('window.changes')).toBe(1);
    });

    test('expectSelected fails when the custom select is missing', async ({ page }) => {
        await page.setContent('<p>Nothing here</p>');
        const size = create(page.getByTestId('size'));
        await expect(size.expectSelected([], { timeout: 200 })).rejects.toThrow(
            /CustomSelect is not on the page/,
        );
    });

    test('accepts regular-expression names and resolver parts', async ({ page }) => {
        await page.setContent(CUSTOM);
        const size = new CustomSelect(page.getByTestId('size'), {
            trigger: (root) => root.locator('button'),
            listbox: (root) => root.page().locator('#lb'),
            options: { small: /^Sma/, large: /arg/ },
        });
        await size.select('large');
        await size.expectSelected('large');
    });
});

test.describe('select labels with special characters', () => {
    const special = `<select aria-label="Odd"><option>x</option><option label='say "hi" \\ now'>one</option><option label="a&#10;b">two</option></select>`;

    test('matches and round-trips quotes, backslashes and newlines', async ({ page }) => {
        await page.setContent(special);
        const odd = new Select(page.getByLabel('Odd'), {
            options: { quoted: 'say "hi" \\ now', nl: 'a\nb' },
        });
        await expect(odd.locators.quotedOption).toHaveCount(1);
        await expect(odd.locators.nlOption).toHaveCount(1);
        for (const name of ['quoted', 'nl'] as const) {
            await odd.select(name);
            expect(await odd.selectedName()).toBe(name);
            await odd.expectSelected(name);
        }
    });
});

/** Never called: these only prove at compile time that declared maps are required and typed. */
export function typeChecks(root: Locator): unknown {
    // @ts-expect-error the declared options map is missing
    const select = new Select<{ options: { fr: string } }>(root, {});
    // @ts-expect-error the declared options map is missing
    const custom = new CustomSelect<{ options: { small: string } }>(root, {});
    const ok = new Select(root, { options: { fr: 'France' } });
    return [select, custom, ok.locators.frOption];
}

type TFrOnlyLocators = Select<{ options: { fr: string } }>['locators'];
// @ts-expect-error uk was not configured
export type TUnavailableOption = TFrOnlyLocators['ukOption'];

test.describe('select elements', () => {
    test('native select exposes typed elements scoped to the select', async ({ page }) => {
        await page.setContent(NATIVE);
        const country = new Select(page.getByLabel('Country'), {
            options: { uk: 'United Kingdom' },
            elements: {
                first: (root) => root.locator('option').first(),
                france: page.getByLabel('Country').getByText('France'),
            },
        });

        await country.elements.first.expectText('Choose');
        await country.elements.france.expectText('France');
        await expect(country.locators.first).toHaveText('Choose');
        await expect(country.locators.ukOption).toBeAttached();
    });

    test('native select throws when an element name clashes with an option locator', async ({
        page,
    }) => {
        await page.setContent(NATIVE);
        expect(
            () =>
                new Select(page.getByLabel('Country'), {
                    options: { uk: 'United Kingdom' },
                    elements: { ukOption: (root) => root.locator('option').first() },
                }),
        ).toThrow(/ukOption/);
    });

    test('custom select exposes typed elements scoped to the root', async ({ page }) => {
        await page.setContent(CUSTOM);
        const size = new CustomSelect(page.getByTestId('size'), {
            options: { small: 'Small', large: 'Large' },
            elements: {
                toggle: button((root) => root.locator('button')),
                wrapper: (root) => root.locator('button'),
            },
        });

        await size.elements.toggle.click();
        await size.expectOpen();
        await size.elements.wrapper.expectVisible();
        await expect(size.locators.toggle).toHaveText('Choose size');
        await expect(size.locators.wrapper).toBeVisible();
        await size.select('large');
    });

    test('custom select throws when a name clashes with an existing locator', async ({ page }) => {
        await page.setContent(CUSTOM);
        const root = page.getByTestId('size');
        expect(
            () =>
                new CustomSelect(root, {
                    options: { small: 'Small' },
                    elements: { listbox: (scope) => scope.locator('button') },
                }),
        ).toThrow(/listbox/);
        expect(
            () =>
                new CustomSelect(root, {
                    options: { small: 'Small' },
                    elements: { smallOption: (scope) => scope.locator('button') },
                }),
        ).toThrow(/smallOption/);
    });
});

/** Consumes a value so a type-only check has a use for it. */
function discard(...values: readonly unknown[]): number {
    return values.length;
}

/** Never called: it only proves unknown names and missing declared maps fail to compile. */
export function typedSelectMaps(root: Locator): unknown {
    const native = new Select(root, {
        options: { uk: 'United Kingdom' },
        elements: { first: (scope) => scope.locator('option').first() },
    });
    // @ts-expect-error `nope` is not a configured element
    discard(native.elements.nope);
    const custom = new CustomSelect(root, {
        options: { small: 'Small' },
        elements: { wrapper: (scope) => scope.locator('div') },
    });
    // @ts-expect-error `nope` is not a configured element
    discard(custom.elements.nope);
    // @ts-expect-error the declared elements map is missing
    return new Select<{ options: { uk: string }; elements: { first: Locator } }>(root, {
        options: { uk: 'UK' },
    });
}
