import { expect, type Locator } from '@playwright/test';
import { Link } from '../../atoms/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import { BaseComponent, expectExactText, ItemMapBuilder } from '../../base/index.ts';
import type {
    ItemGroup,
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import type { IBreadcrumbConfig, TBreadcrumbLocators } from './types.ts';

/** Builds a breadcrumb's `links` map as links. */
const ITEMS = new ItemMapBuilder<IBreadcrumbConfig, 'links', Link, 'Link'>({
    owner: 'Breadcrumb',
    key: 'links',
    role: 'link',
    suffix: 'Link',
    create: (locator) => new Link(locator),
});

/** Matches the item marked as the current page, whether it is a link or plain text. */
const CURRENT_SELECTOR = '[aria-current="page"]';

/**
 * A breadcrumb trail landmark.
 *
 * @remarks
 * `root` is the `nav` landmark. Trail items are its `listitem` elements, so labels are the visible
 * text of each item; keep decorative separators out of the item text (for example in CSS or
 * `aria-hidden` elements that render no text). The current item is the one marked
 * `aria-current="page"`, which may be a link or plain text. Named links are optional and give
 * typed navigation.
 *
 * @example
 * ```ts
 * const crumbs = new Breadcrumb(page.getByRole('navigation', { name: 'Breadcrumb' }), {
 *     links: { home: 'Home', products: 'Products' },
 * });
 * await crumbs.expectTrail(['Home', 'Products', 'Shoes']);
 * await crumbs.navigateTo('products');
 * ```
 *
 * @typeParam TConfig - The breadcrumb configuration, inferred from the constructor argument.
 * @public
 */
export class Breadcrumb<
    TConfig extends IBreadcrumbConfig = TUnnamedConfig<IBreadcrumbConfig>,
> extends BaseComponent<TBreadcrumbLocators<TConfig>> {
    /** Semantic links generated from the configured link map. */
    public readonly links: TRoleElements<TConfigItems<TConfig, 'links'>, Link>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The links, looked up and checked by name. */
    readonly #group: ItemGroup<TConfigItemName<TConfig, 'links'>, Link>;

    /**
     * Creates a breadcrumb from its landmark alone, with no named links.
     *
     * @param root - The locator for the breadcrumb `nav` landmark.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a breadcrumb from its landmark and a configuration.
     *
     * @param root - The locator for the breadcrumb `nav` landmark.
     * @param config - Named links and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IBreadcrumbConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IBreadcrumbConfig, IBreadcrumbConfig> = {},
    ) {
        const maps = ITEMS.build<TConfig>(root, config);
        super(root, maps.locators);
        this.links = maps.items;
        this.elements = maps.elements;
        this.#group = maps.group;
    }

    /**
     * Reads the label of every trail item, in order. Reads once and does not retry.
     *
     * @returns The trimmed text of each item.
     */
    public async labels(): Promise<string[]> {
        const texts = await this.items().allInnerTexts();
        return texts.map((text) => text.trim());
    }

    /**
     * Asserts the whole trail, retrying until it matches or the timeout passes.
     *
     * @param labels - The expected labels, in order; the trail must have exactly these items. A
     * string is a whole label, and a regular expression matches part of one.
     * @param options - How long to retry each check.
     * @throws An assertion error if the breadcrumb is not on the page, or the trail still differs
     * at the timeout.
     */
    public async expectTrail(
        labels: readonly (string | RegExp)[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.expectOnPage(options);
        await expect(this.items()).toHaveText([...labels], options);
    }

    /**
     * Follows a configured link.
     *
     * @param name - The configured link name.
     * @param options - Playwright's options for the click.
     */
    public async navigateTo(
        name: TConfigItemName<TConfig, 'links'>,
        options?: TActionOptions<'click'>,
    ): Promise<void> {
        await this.#group.named(name).click(options);
    }

    /**
     * Follows the link with an exact accessible name, configured or not.
     *
     * @param label - The link's accessible name.
     * @param options - Playwright's options for the click.
     */
    public async navigateToText(label: string, options?: TActionOptions<'click'>): Promise<void> {
        await this.root.getByRole('link', { name: label, exact: true }).click(options);
    }

    /**
     * Reads the label of the current item. Reads once and does not retry.
     *
     * @param options - Playwright's options for reading the text.
     * @returns The trimmed text of the item marked `aria-current="page"`.
     * @throws A Playwright `TimeoutError` if no item is marked current.
     */
    public async currentLabel(options?: TActionOptions<'innerText'>): Promise<string> {
        return (await this.root.locator(CURRENT_SELECTOR).first().innerText(options)).trim();
    }

    /**
     * Asserts the current item's label, retrying until it matches or the timeout passes.
     *
     * @param label - The whole label of the item marked `aria-current="page"`, or a pattern.
     * @param options - How long to retry each check.
     * @throws An assertion error if the breadcrumb or its current item is missing, or the label
     * differs at the timeout.
     */
    public async expectCurrent(label: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await this.expectOnPage(options);
        await expectExactText(this.root.locator(CURRENT_SELECTOR).first(), label, options);
    }

    /**
     * Asserts that the landmark exists, so no assertion can pass without it.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the breadcrumb is not on the page at the timeout.
     */
    private async expectOnPage(options?: TAssertionOptions): Promise<void> {
        await expect(this.root, 'Breadcrumb is not on the page').toBeAttached(options);
    }

    /**
     * The trail items.
     *
     * @returns A locator for every list item in the landmark.
     */
    private items(): Locator {
        return this.root.getByRole('listitem');
    }
}
