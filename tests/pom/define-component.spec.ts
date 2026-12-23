import { expect, test } from '../../src/pom/index.ts';
import { BaseComponent, button, Dialog, defineComponent, definePage } from '../../src/pom/index.ts';

const HTML = `
    <article class="product" data-sku="kettle">
        <h2>Blue kettle</h2>
        <span class="price">30</span>
        <button>Add to cart</button>
        <div class="rating"><span class="stars">4</span><button>Rate</button></div>
    </article>
    <article class="product" data-sku="toaster">
        <h2>Red toaster</h2>
        <span class="price">25</span>
        <button>Add to cart</button>
        <div class="rating"><span class="stars">5</span><button>Rate</button></div>
    </article>
    <div role="dialog" aria-label="Basket"><p>2 items</p><button>Close</button></div>
`;

/** A small component, to nest inside another. */
class Rating extends defineComponent({
    stars: (root) => root.locator('.stars'),
    rate: button('Rate'),
}) {
    public async expectStars(stars: number): Promise<void> {
        await this.stars.expectText(String(stars));
    }
}

class ProductCard extends defineComponent({
    title: (root) => root.getByRole('heading'),
    price: (root) => root.locator('.price'),
    addToCart: button('Add to cart'),
    rating: (root) => new Rating(root.locator('.rating')),
}) {
    public added = false;

    public async add(): Promise<void> {
        await this.addToCart.click();
        this.added = true;
    }
}

class ShopPage extends definePage({
    path: 'https://pom.test/shop',
    sections: {
        kettle: (root) => new ProductCard(root.locator('[data-sku="kettle"]')),
        toaster: (root) => new ProductCard(root.locator('[data-sku="toaster"]')),
        basket: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Basket' }), { closeButton: 'Close' }),
    },
}) {}

test.describe('defineComponent', () => {
    test.beforeEach(async ({ page }) => {
        await page.route('https://pom.test/shop', async (route) =>
            route.fulfill({ contentType: 'text/html', body: HTML }),
        );
    });

    test('composes parts into components into pages, scoped per copy', async ({ web }) => {
        const shop = await web.open(ShopPage);
        const { kettle, toaster } = shop;

        expect(kettle).toBeInstanceOf(BaseComponent);
        await kettle.expectVisible();
        await kettle.title.expectText('Blue kettle');
        await toaster.price.expectText('25');
        await expect(kettle.addToCart.locator).toHaveCount(1);
        await expect(kettle.price.locator).toHaveText('30');
        await kettle.rating.expectStars(4);
        await toaster.rating.expectStars(5);
        await expect(toaster.rating.rate.locator).toHaveCount(1);
        await expect(shop.basket.locators.closeButton).toHaveCount(1);

        await kettle.add();
        expect(kettle.added).toBe(true);
        expect(toaster.added).toBe(false);
    });

    test('works with no parts at all', ({ page }) => {
        class Plain extends defineComponent({}) {}
        const plain = new Plain(page.locator('body'));
        expect(plain).toBeInstanceOf(BaseComponent);
        expect(plain.locators).toEqual({});
    });

    test('rejects a part name that the component already uses', ({ page }) => {
        const components = {
            // @ts-expect-error -- `root` is the component's own locator
            root: defineComponent({ root: button('Save') }),
            // @ts-expect-error -- `expectVisible` would replace the component's own check
            expectVisible: defineComponent({ expectVisible: button('Save') }),
            // @ts-expect-error -- `then` would make `await` treat the component as a promise
            then: defineComponent({ then: button('Save') }),
        };
        for (const [name, componentClass] of Object.entries(components)) {
            expect(() => new componentClass(page.locator('body'))).toThrow(
                `DefinedComponent cannot use the name "${name}" here, because it is already used. Choose another name.`,
            );
        }
    });

    test('types every name and rejects unknown ones at compile time', ({ page }) => {
        const card = new ProductCard(page.locator('body'));
        expect(card.addToCart).toBeDefined();

        // @ts-expect-error -- unknown parts are rejected
        const part: unknown = card.missing;
        // @ts-expect-error -- unknown parts of a nested component are rejected
        const nested: unknown = card.rating.missing;
        expect([part, nested]).toEqual([undefined, undefined]);

        // @ts-expect-error -- a component has no path, and a string is not a part
        expect(defineComponent({ path: '/' })).toBeDefined();
    });
});
