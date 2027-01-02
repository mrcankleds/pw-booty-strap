import { expect, type Locator } from '@playwright/test';
import { DisclosureButton } from '../../atoms/button/index.ts';
import { Link } from '../../atoms/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import { createRoleMap } from '../../atoms/util.ts';
import {
    ANY_CURRENT_SELECTOR,
    BaseComponent,
    ItemMapBuilder,
    itemNamed,
    namedSources,
} from '../../base/index.ts';
import type {
    ItemGroup,
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { INavigationConfig, TNavigationLocators } from './types.ts';

/** Builds a navigation's `links` map. */
const LINKS = new ItemMapBuilder<INavigationConfig, 'links', Link, 'Link'>({
    owner: 'Navigation',
    key: 'links',
    role: 'link',
    suffix: 'Link',
    create: (locator) => new Link(locator),
});

/**
 * A site navigation: a `nav` landmark of links, optionally with disclosure buttons that expand
 * groups of links (WAI-ARIA APG "Disclosure navigation menu").
 *
 * @remarks
 * The root is the landmark itself. The current page is the link with `aria-current`.
 * {@link Navigation.navigateTo} clicks a link and does not open sections for you: a link inside a
 * collapsed section is not actionable, so call {@link Navigation.expandSection} first. The
 * component does not know which links belong to which section, so it cannot do this reliably.
 *
 * @example
 * ```ts
 * const nav = new Navigation(page.getByRole('navigation', { name: 'Main' }), {
 *     links: { home: 'Home', pricing: 'Pricing' },
 *     sections: { products: 'Products' },
 * });
 * await nav.expandSection('products');
 * await nav.navigateTo('pricing');
 * await nav.expectCurrent('pricing');
 * ```
 *
 * @public
 */
export class Navigation<TConfig extends INavigationConfig> extends BaseComponent<
    TNavigationLocators<TConfig>
> {
    /** The links, by configured name. */
    public readonly links: TRoleElements<TConfigItems<TConfig, 'links'>, Link>;
    /** The disclosure buttons of the expandable sections, by configured name. */
    public readonly sections: TRoleElements<TConfigItems<TConfig, 'sections'>, DisclosureButton>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The links, looked up and checked by name. */
    readonly #group: ItemGroup<TConfigItemName<TConfig, 'links'>, Link>;

    /**
     * Creates a navigation from its landmark and its link names.
     *
     * @param root - The locator for the navigation landmark.
     * @param config - The links, optional sections, and optional extra elements.
     * @throws If two locator names collide.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, INavigationConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<INavigationConfig, INavigationConfig>,
    ) {
        const maps = LINKS.build<TConfig>(root, config, {
            extra: namedSources('sections', config.sections, 'Trigger'),
        });
        const sectionMap = createRoleMap<
            TConfigItems<TConfig, 'sections'>,
            DisclosureButton,
            'Trigger'
        >(root, config.sections as TConfigItems<TConfig, 'sections'> | undefined, {
            role: 'button',
            suffix: 'Trigger',
            create: (locator) => new DisclosureButton(locator),
        });

        super(root, { ...maps.locators, ...sectionMap.locators });
        this.links = maps.items;
        this.sections = sectionMap.elements;
        this.elements = maps.elements;
        this.#group = maps.group;
    }

    /**
     * Follows one link by clicking it.
     *
     * @remarks
     * Expand the containing section first with {@link Navigation.expandSection} when the link is
     * inside a collapsed group.
     *
     * @param link - The link name.
     * @param options - Playwright's options for the click.
     */
    public async navigateTo(
        link: TConfigItemName<TConfig, 'links'>,
        options?: TActionOptions<'click'>,
    ): Promise<void> {
        await this.#group.named(link).click(options);
    }

    /**
     * Finds the link that is marked as the current page, without retrying.
     *
     * @remarks
     * Links that are not in the accessibility tree right now, such as those inside a collapsed
     * section, are skipped rather than waited for.
     *
     * @returns The name of the first link with `aria-current` (other than `"false"`), or
     * `undefined` if none is current.
     */
    public async currentLink(): Promise<TConfigItemName<TConfig, 'links'> | undefined> {
        const current = this.root.locator(ANY_CURRENT_SELECTOR);
        const matches = await Promise.all(
            this.#group.names.map(
                async (name) => await this.links[name].locator.and(current).count(),
            ),
        );
        return this.#group.names.find((_name, index) => (matches[index] ?? 0) > 0);
    }

    /**
     * Asserts that one link is the current page, retrying until it is or the timeout passes.
     *
     * @param link - The link name.
     * @param options - How long to retry each check.
     * @throws An assertion error if the navigation is not on the page, or the link is not current
     * at the timeout.
     */
    public async expectCurrent(
        link: TConfigItemName<TConfig, 'links'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect(this.root, 'Navigation is not on the page').toBeAttached(options);
        const current = this.#group
            .named(link)
            .locator.and(this.root.page().locator(ANY_CURRENT_SELECTOR));
        await expect(current, `Navigation link "${link}" is not current`).toHaveCount(1, options);
    }

    /**
     * Expands one section, clicking its button only if it is collapsed.
     *
     * @param section - The section name.
     */
    public async expandSection(section: TConfigItemName<TConfig, 'sections'>): Promise<void> {
        await itemNamed('Navigation', this.sections, section).expand();
    }

    /**
     * Collapses one section, clicking its button only if it is expanded.
     *
     * @param section - The section name.
     */
    public async collapseSection(section: TConfigItemName<TConfig, 'sections'>): Promise<void> {
        await itemNamed('Navigation', this.sections, section).collapse();
    }

    /**
     * Asserts that one section is expanded, retrying until it is or the timeout passes.
     *
     * @param section - The section name.
     * @param options - How long to retry.
     * @throws An assertion error if the section is still collapsed at the timeout.
     */
    public async expectSectionExpanded(
        section: TConfigItemName<TConfig, 'sections'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await itemNamed('Navigation', this.sections, section).expectExpanded(options);
    }

    /**
     * Asserts that one section is collapsed, retrying until it is or the timeout passes.
     *
     * @param section - The section name.
     * @param options - How long to retry.
     * @throws An assertion error if the section is still expanded at the timeout.
     */
    public async expectSectionCollapsed(
        section: TConfigItemName<TConfig, 'sections'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await itemNamed('Navigation', this.sections, section).expectCollapsed(options);
    }
}
