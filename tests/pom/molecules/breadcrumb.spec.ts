import { expect, test, type Locator } from '@playwright/test';
import { Breadcrumb } from '../../../src/pom/molecules/breadcrumb/index.ts';

const HTML = `
<nav aria-label="Breadcrumb" data-testid="crumbs">
  <ol>
    <li><a href="#home">Home</a></li>
    <li><a href="#products">Products</a></li>
    <li><span aria-current="page">Shoes</span></li>
  </ol>
  <span data-testid="hint">You are here</span>
</nav>
<div id="where"></div>
<script>
  window.addEventListener('hashchange', () => {
    document.getElementById('where').textContent = location.hash;
  });
</script>`;

function create(root: Locator): Breadcrumb<{
    links: { home: string; products: string };
    elements: { hint: Locator };
}> {
    return new Breadcrumb(root, {
        links: { home: 'Home', products: 'Products' },
        elements: { hint: root.getByTestId('hint') },
    });
}

test.describe('breadcrumb component', () => {
    test('reads and asserts the trail and current item', async ({ page }) => {
        await page.setContent(HTML);
        const crumbs = create(page.getByTestId('crumbs'));

        expect(await crumbs.labels()).toEqual(['Home', 'Products', 'Shoes']);
        await crumbs.expectTrail(['Home', 'Products', 'Shoes']);
        expect(await crumbs.currentLabel()).toBe('Shoes');
        await crumbs.expectCurrent('Shoes');
        await crumbs.links.home.expectHref('#home');
        await crumbs.elements.hint.expectText('You are here');
        await expect(crumbs.locators.productsLink).toBeVisible();
    });

    test('navigates by configured name and by text', async ({ page }) => {
        await page.setContent(HTML);
        const crumbs = create(page.getByTestId('crumbs'));

        await crumbs.navigateTo('products');
        await expect(page.locator('#where')).toHaveText('#products');
        await crumbs.navigateToText('Home');
        await expect(page.locator('#where')).toHaveText('#home');
    });

    test('works with no configuration and a link as the current item', async ({ page }) => {
        await page.setContent(
            '<nav><ol><li><a href="#a">A</a></li><li><a href="#b" aria-current="page">B</a></li></ol></nav>',
        );
        const crumbs = new Breadcrumb(page.locator('nav'));
        await crumbs.expectTrail(['A', 'B']);
        await crumbs.expectCurrent('B');
    });

    test('infers unannotated resolvers', async ({ page }) => {
        await page.setContent(HTML);
        const crumbs = new Breadcrumb(page.getByTestId('crumbs'), {
            links: { home: (root) => root.getByRole('link', { name: 'Home' }) },
            elements: { hint: (root) => root.getByTestId('hint') },
        });
        await crumbs.navigateTo('home');
        await expect(crumbs.locators.hint).toBeVisible();
    });

    test('assertions require the breadcrumb to be on the page', async ({ page }) => {
        await page.setContent('<p>No trail</p>');
        const crumbs = new Breadcrumb(page.locator('nav'));
        const options = { timeout: 200 };

        await expect(crumbs.expectTrail([], options)).rejects.toThrow(
            /Breadcrumb is not on the page/,
        );
        await expect(crumbs.expectCurrent('Shoes', options)).rejects.toThrow(
            /Breadcrumb is not on the page/,
        );
    });

    test('accepts RegExp names for links', async ({ page }) => {
        await page.setContent(HTML);
        const crumbs = new Breadcrumb(page.getByTestId('crumbs'), { links: { home: /hom/i } });

        await crumbs.navigateTo('home');
        await expect(page.locator('#where')).toHaveText('#home');
    });

    test('has no link names without a configuration', ({ page }) => {
        const crumbs = new Breadcrumb(page.locator('nav'));

        // @ts-expect-error no links were configured
        expect(async () => crumbs.navigateTo('home')).toBeInstanceOf(Function);
    });

    test('rejects colliding names', ({ page }) => {
        expect(
            () =>
                new Breadcrumb(page.locator('nav'), {
                    links: { hint: 'Hint' },
                    elements: { hintLink: (root) => root.locator('i') },
                }),
        ).toThrow(/hintLink/);
    });
});

// @ts-expect-error other was not configured
export type TUnavailableLink = Breadcrumb<{ links: { home: string } }>['links']['other'];

export function missingLinks(root: Locator): unknown {
    // @ts-expect-error links is required once declared
    return new Breadcrumb<{ links: { home: string } }>(root, {});
}
