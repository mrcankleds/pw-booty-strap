import type { Locator, Page } from '@playwright/test';
import {
    createPageApi,
    NetworkUtility,
    type IBasePageOptions,
    type IStandardUtilities,
    type TPageApi,
} from '../utilities/index.ts';

/**
 * The constructor arguments after `page`: the options are required only when `TOptions` has a
 * required property (such as `apiUrl`), and optional otherwise.
 *
 * @typeParam TOptions - The page's options type.
 *
 * @public
 */
export type TBasePageArgs<TOptions extends IBasePageOptions> =
    // `Partial<T>` is assignable to `T` only when every property of `T` is already optional.
    Partial<TOptions> extends TOptions ? [options?: TOptions] : [options: TOptions];

/**
 * Base class for a page object: one class per page (or route) of the application under test.
 *
 * @remarks
 * Subclasses declare their `path` and expose the actions and checks that tests need. Keep
 * assertions about the page's own behaviour here, and keep locators private so that a markup
 * change only ever means editing one class.
 *
 * @example
 * ```ts
 * import { expect } from '@playwright/test';
 * import { BaseLocator, BasePage } from 'pw-booty-strap/pom';
 *
 * class HomePage extends BasePage {
 *     public readonly path = '/';
 *     private readonly heading = new BaseLocator(this.page.getByRole('heading', { level: 1 }));
 *
 *     public async expectTitle(text: string): Promise<void> {
 *         await this.heading.expectText(text);
 *     }
 * }
 *
 * await new HomePage(page).goto();
 *
 * // Give the page an API URL and `this.api` becomes available, checked at compile time.
 * class UsersPage extends BasePage<{ apiUrl: string }> {
 *     public readonly path = '/users';
 *
 *     public async createUser(name: string): Promise<void> {
 *         const response = await this.api.post('/users', { data: { name } });
 *         await expect(response).toBeOK();
 *     }
 * }
 *
 * await new UsersPage(page, { apiUrl: 'https://example.com/api' }).goto();
 * ```
 *
 * @typeParam TOptions - The page's options. Include `api` (a generated API's slug or definition)
 *   for a typed `api`, or `apiUrl: string` for the untyped one.
 *
 * @public
 */
export abstract class BasePage<TOptions extends IBasePageOptions = IBasePageOptions> {
    /** The Playwright page that this object drives. */
    public readonly page: Page;

    /**
     * The document root (`:root`), which the page's named locators are scoped to.
     *
     * @remarks
     * It plays the same part as a component's `root`, so a page can use the same definitions and
     * resolvers as a component, such as `(root) => root.getByLabel('Email')`.
     */
    public readonly root: Locator;

    /** The network helpers that add to Playwright's own. */
    public readonly util: IStandardUtilities;

    /** The configured API client, available only when the page's options include an API. */
    declare public readonly api: TPageApi<TOptions>;

    /**
     * Where the page lives. Relative paths are resolved against the `baseURL` in the Playwright
     * config.
     */
    public abstract readonly path: string;

    /**
     * Creates a page object for a Playwright page.
     *
     * @param page - The Playwright page, usually from the `page` test fixture.
     * @param args - The page's options; required when `TOptions` has required properties.
     */
    public constructor(page: Page, ...args: TBasePageArgs<TOptions>) {
        this.page = page;
        this.root = page.locator(':root');
        const [options] = args;
        this.util = { network: new NetworkUtility(page) };
        const api = createPageApi(page, options);
        if (api !== undefined) {
            Object.defineProperty(this, 'api', {
                configurable: false,
                enumerable: true,
                value: api,
                writable: false,
            });
        }
    }

    /**
     * Opens the page and waits until it is ready.
     *
     * @returns This page object, so that calls can be chained.
     * @throws An `Error` if navigation fails, or whatever {@link BasePage.waitUntilReady} throws.
     */
    public async goto(): Promise<this> {
        await this.page.goto(this.path);
        await this.waitUntilReady();
        return this;
    }

    /**
     * Waits until the page is ready to use. Does nothing by default.
     *
     * @remarks
     * Override it to wait for something that proves the page has loaded, such as a heading. Prefer
     * a web-first assertion over a fixed delay.
     */
    public async waitUntilReady(): Promise<void> {
        // Nothing to wait for by default; Playwright's own navigation wait is enough.
    }
}
