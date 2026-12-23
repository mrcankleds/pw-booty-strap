import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { Card } from '../../../src/pom/molecules/card/index.ts';

const HTML = `
<article data-testid="kettle">
  <h2><a href="#kettle">Blue kettle</a></h2>
  <p class="price">$30</p>
  <button>Add to cart</button>
</article>
<article data-testid="mug">
  <h3>Red mug</h3>
  <p class="price">$8</p>
  <a href="#info">Details</a>
  <a href="#buy" class="primary">Buy now</a>
</article>
<article data-testid="plain"><h3>Plain</h3></article>`;

test.describe('card component', () => {
    test('reads the title and opens the default link with typed elements', async ({ page }) => {
        await page.setContent(HTML);
        const card = new Card(page.getByTestId('kettle'), {
            elements: {
                price: (scope) => scope.locator('.price'),
                addToCart: button('Add to cart'),
            },
        });

        expect(await card.title()).toBe('Blue kettle');
        await card.expectTitle(/kettle/i);
        await card.elements.price.expectText('$30');
        await expect(card.locators.addToCart).toBeVisible();
        await card.elements.addToCart.expectEnabled();
        await card.open();
        expect(page.url()).toContain('#kettle');
    });

    test('uses a configured link and title', async ({ page }) => {
        await page.setContent(HTML);
        const card = new Card(page.getByTestId('mug'), {
            title: (scope) => scope.getByRole('heading'),
            link: 'Buy now',
        });

        await card.expectTitle('Red mug');
        await card.link.expectHref('#buy');
        await card.open();
        expect(page.url()).toContain('#buy');
    });

    test('open throws a clear error when the card has no link', async ({ page }) => {
        await page.setContent(HTML);
        const card = new Card(page.getByTestId('plain'), {});

        await expect(card.open()).rejects.toThrow(/no link to open/);
    });

    test('partial and exact title, with a RegExp link name and a resolver title', async ({
        page,
    }) => {
        await page.setContent(HTML);
        const card = new Card(page.getByTestId('mug'), {
            title: (scope) => scope.locator('h3'),
            link: /^Buy/,
        });

        await card.expectTitle('Red');
        await card.expectExactTitle('Red mug');
        await card.link.expectHref('#buy');
        await expect(card.expectExactTitle('Red', { timeout: 200 })).rejects.toThrow();
    });

    test('a missing card fails, and root alone gives no names', async ({ page }) => {
        await page.setContent(HTML);
        const missing = new Card(page.getByTestId('missing'));

        await expect(missing.expectTitle('', { timeout: 200 })).rejects.toThrow();
        await expect(missing.expectExactTitle('', { timeout: 200 })).rejects.toThrow();
        const none: [keyof typeof missing.elements] extends [never] ? true : false = true;
        expect(none).toBe(true);
    });

    test('rejects duplicate locator names', ({ page }) => {
        const root = page.locator('body');
        expect(
            () =>
                new Card(root, {
                    link: 'Buy now',
                    elements: { link: (scope) => scope.locator('b') },
                }),
        ).toThrow('"link" is defined more than once (link, elements.link)');
    });

    test('types are enforced at compile time', ({ page }) => {
        const root = page.locator('body');
        // @ts-expect-error -- a declared elements map must be supplied
        const missing = new Card<{ elements: { buy: ElementDescriptor<Button> } }>(root, {});
        expect(missing).toBeDefined();
    });
});
