import { expect, test, type Locator } from '@playwright/test';
import { Navigation } from '../../../src/pom/organisms/navigation/index.ts';

const HTML = `
<nav aria-label="Main" data-testid="nav">
  <ul>
    <li><a href="#home" aria-current="page">Home</a></li>
    <li>
      <button aria-expanded="false" aria-controls="products"
        onclick="const o=this.getAttribute('aria-expanded')!=='true';
          this.setAttribute('aria-expanded',String(o));
          document.getElementById('products').hidden=!o">Products</button>
      <ul id="products" hidden>
        <li><a href="#widgets">Widgets</a></li>
      </ul>
    </li>
    <li><a href="#about">About</a></li>
  </ul>
  <p id="note">Note</p>
</nav>
<script>
  addEventListener('hashchange', () => {
    document.querySelectorAll('nav a').forEach((a) => {
      if (a.getAttribute('href') === location.hash) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  });
</script>`;

const LINKS = { home: 'Home', widgets: 'Widgets', about: 'About' } as const;

test.describe('Navigation', () => {
    test('exposes typed links, sections and locators', async ({ page }) => {
        await page.setContent(HTML);
        const nav = new Navigation(page.getByTestId('nav'), {
            links: LINKS,
            sections: { products: 'Products' },
        });

        await nav.links.about.expectHref('#about');
        await nav.sections.products.expectCollapsed();
        await expect(nav.locators.homeLink).toHaveText('Home');
        await expect(nav.locators.productsTrigger).toHaveText('Products');
    });

    test('navigates, tracks the current link and drives sections', async ({ page }) => {
        await page.setContent(HTML);
        const nav = new Navigation(page.getByTestId('nav'), {
            links: LINKS,
            sections: { products: 'Products' },
        });

        expect(await nav.currentLink()).toBe('home');
        await nav.navigateTo('about');
        await nav.expectCurrent('about');
        expect(await nav.currentLink()).toBe('about');

        await nav.expandSection('products');
        await nav.expectSectionExpanded('products');
        await nav.navigateTo('widgets');
        await nav.expectCurrent('widgets');
        await nav.collapseSection('products');
        await nav.expectSectionCollapsed('products');
    });

    test('reports no current link when none is marked', async ({ page }) => {
        await page.setContent('<nav><a href="#a">A</a></nav>');
        const nav = new Navigation(page.locator('nav'), { links: { a: 'A' } });

        expect(await nav.currentLink()).toBeUndefined();
    });

    test('supports extra elements and infers an unannotated nested resolver', async ({ page }) => {
        await page.setContent(HTML);
        const nav = new Navigation(page.getByTestId('nav'), {
            links: { about: (root) => root.getByRole('link', { name: 'About' }) },
            elements: { note: (root) => root.locator('#note') },
        });

        await nav.elements.note.expectText('Note');
        await nav.navigateTo('about');
        await nav.expectCurrent('about');
    });

    test('expectCurrent requires the navigation to be on the page', async ({ page }) => {
        await page.setContent('<a href="#a" aria-current="page">A</a>');
        const nav = new Navigation(page.locator('nav'), {
            links: { a: page.getByRole('link', { name: 'A' }) },
        });

        await expect(nav.expectCurrent('a', { timeout: 200 })).rejects.toThrow(
            /Navigation is not on the page/,
        );
    });

    test('accepts RegExp names for links and sections', async ({ page }) => {
        await page.setContent(HTML);
        const nav = new Navigation(page.getByTestId('nav'), {
            links: { about: /abo/i },
            sections: { products: /prod/i },
        });

        await nav.expandSection('products');
        await nav.navigateTo('about');
        await nav.expectCurrent('about');
    });

    test('rejects colliding locator names', async ({ page }) => {
        await page.setContent(HTML);

        expect(
            () =>
                new Navigation(page.getByTestId('nav'), {
                    links: { a: 'Home' },
                    elements: { aLink: (root: Locator) => root.locator('a') },
                }),
        ).toThrow(/aLink/);
    });
});

export type TTypedLinkLocator = Navigation<{ links: { home: string } }>['locators']['homeLink'];

// @ts-expect-error about was not configured
export type TUnavailableLink = Navigation<{ links: { home: string } }>['links']['about'];

export function missingLinks(root: Locator): unknown {
    // @ts-expect-error links is required
    return new Navigation(root, {});
}
