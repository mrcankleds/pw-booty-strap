import { expect, test, type Locator } from '@playwright/test';
import {
    BaseComponent,
    BaseLocator,
    OpenableComponent,
    TextInput,
} from '../../../src/pom/index.ts';
import { createPartMap } from '../../../src/pom/base/index.ts';

class Card extends BaseComponent {
    public readonly title: BaseLocator = new BaseLocator(this.root.getByTestId('title'));
    public readonly button: BaseLocator = new BaseLocator(
        this.root.getByRole('button', { name: 'Add' }),
    );
    public readonly note: TextInput = new TextInput(this.root.getByLabel('Note'));
}

class Panel extends BaseComponent {
    public readonly card: Card;

    public constructor(root: Locator) {
        super(root);
        this.card = new Card(root.locator('.card'));
    }
}

/** An openable component without a trigger of its own. */
class Sheet extends OpenableComponent {
    public async close(): Promise<void> {
        await this.requireOpen('Sheet', { timeout: 100 });
        await this.root.getByRole('button', { name: 'Close' }).click();
        await this.expectClosed();
    }
}

const HTML = `
<section class="card" id="one">
  <h2 data-testid="title">One</h2>
  <label>Note <input /></label>
  <button onclick="this.textContent='Added'">Add</button>
</section>
<section class="card" id="two">
  <h2 data-testid="title">Two</h2>
  <label>Note <input /></label>
  <button onclick="this.textContent='Added'">Add</button>
</section>
<div id="panel"><section class="card"><h2 data-testid="title">Nested</h2></section></div>`;

test.describe('BaseComponent', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(HTML);
    });

    test('instances are scoped to their own root', async ({ page }) => {
        const one = new Card(page.locator('#one'));
        const two = new Card(page.locator('#two'));
        await one.title.expectText('One');
        await two.title.expectText('Two');

        await one.note.fill('hello');
        await one.button.click();
        await expect(page.locator('#one input')).toHaveValue('hello');
        await expect(page.locator('#two input')).toHaveValue('');
        await expect(page.locator('#one button')).toHaveText('Added');
        await expect(page.locator('#two button')).toHaveText('Add');
    });

    test('expectVisible checks the root', async ({ page }) => {
        await new Card(page.locator('#one')).expectVisible();
    });

    test('reports and asserts visibility', async ({ page }) => {
        const one = new Card(page.locator('#one'));
        const missing = new Card(page.locator('#missing'));
        const shown = [await one.isVisible(), await missing.isVisible()];
        expect(shown).toEqual([true, false]);
        await missing.expectHidden();
        await expect(one.expectHidden({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectVisible({ timeout: 50 })).rejects.toThrow(/50ms/u);
    });

    test('requireOpen names a component that never opened', async ({ page }) => {
        await page.setContent(
            '<div id="sheet"><button onclick="this.parentElement.hidden = true">Close</button></div>',
        );
        const sheet = new Sheet(page.locator('#sheet'));
        await sheet.close();
        await expect(sheet.expectOpen({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(sheet.close()).rejects.toThrow(/Sheet is not open/u);
    });

    test('createPartMap resolves configured parts only', async ({ page }) => {
        const root = page.locator('#one');
        const title = (scope: Locator): Locator => scope.getByTestId('title');
        const parts = createPartMap(root, { title }, ['title', 'message']);
        await expect(parts.locators.title ?? root).toHaveText('One');
        expect(Object.keys(parts.locators)).toEqual(['title']);
        expect(parts.sources).toEqual([['title', 'title']]);
    });

    test('supports nested components', async ({ page }) => {
        const panel = new Panel(page.locator('#panel'));
        await panel.expectVisible();
        await panel.card.title.expectText('Nested');
    });
});
