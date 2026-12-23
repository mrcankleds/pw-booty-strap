import type { Page } from '@playwright/test';
import type { BasePage } from '../templates/BasePage.ts';

/**
 * Creates page objects for one Playwright page: the `web` fixture.
 *
 * @remarks
 * Page objects are constructed exactly as `new PageClass(page, options)` would, so the same
 * compile-time rule applies: options are required only when the page's options type requires
 * them, as it does for a page with `apiUrl: string`.
 *
 * @example
 * ```ts
 * import { test } from 'pw-booty-strap/pom';
 *
 * test('searches from the home page', async ({ web }) => {
 *     const home = await web.open(HomePage);
 *     await home.searchBox.search('playwright');
 * });
 * ```
 *
 * @public
 */
export class WebFixture {
    /** The Playwright page that every page object created here drives. */
    public readonly page: Page;

    /**
     * Creates the fixture for a page.
     *
     * @param page - The Playwright page, from the `page` fixture.
     */
    public constructor(page: Page) {
        this.page = page;
    }

    /**
     * Creates a page object without navigating.
     *
     * @typeParam TArgs - The page class's constructor arguments after `page`.
     * @typeParam TPage - The page object type.
     * @param pageClass - A concrete class extending {@link BasePage}.
     * @param args - The page's options, when it takes any.
     * @returns The new page object.
     */
    public create<TArgs extends unknown[], TPage extends BasePage>(
        pageClass: new (page: Page, ...args: TArgs) => TPage,
        ...args: TArgs
    ): TPage {
        return new pageClass(this.page, ...args);
    }

    /**
     * Creates a page object and opens it with {@link BasePage.goto}.
     *
     * @typeParam TArgs - The page class's constructor arguments after `page`.
     * @typeParam TPage - The page object type.
     * @param pageClass - A concrete class extending {@link BasePage}.
     * @param args - The page's options, when it takes any.
     * @returns The page object, once the page is ready.
     * @throws Whatever {@link BasePage.goto} throws, such as a navigation error.
     */
    public async open<TArgs extends unknown[], TPage extends BasePage>(
        pageClass: new (page: Page, ...args: TArgs) => TPage,
        ...args: TArgs
    ): Promise<TPage> {
        return await this.create(pageClass, ...args).goto();
    }
}
