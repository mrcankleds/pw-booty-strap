import { expect, type Locator } from '@playwright/test';
import { DisclosureButton } from '../../atoms/button/index.ts';
import { Element } from '../../atoms/Element.ts';
import type { TElementDefinitions, TElementInstances, TRoleElements } from '../../atoms/types.ts';
import { createElementMap } from '../../atoms/util.ts';
import { byId, ExpandableItemsComponent, ItemMapBuilder } from '../../base/index.ts';
import type {
    ItemGroup,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { TAccordionLocators, IAccordionConfig } from './types.ts';

/** Builds an accordion's `items` map as disclosure buttons. */
const ITEMS = new ItemMapBuilder<IAccordionConfig, 'items', DisclosureButton, 'Trigger'>({
    owner: 'Accordion',
    key: 'items',
    role: 'button',
    suffix: 'Trigger',
    create: (locator) => new DisclosureButton(locator),
});

/**
 * An accordion: a stack of header buttons that each show or hide a panel (WAI-ARIA APG).
 *
 * @remarks
 * Each header is a `button` with `aria-expanded`. A panel is found through the header's
 * `aria-controls`, or through an entry in `panels` when the application does not set it. The
 * component does not know whether the accordion is single- or multi-expand: `expand` and
 * `collapse` act on one item, and {@link Accordion.expectOnlyExpanded} asserts the whole state.
 *
 * Actions wait for the new state. A disabled header (`aria-disabled="true"`) is still clicked, so
 * Playwright waits for it to become enabled and `expand` rejects at the timeout; use
 * `expectCollapsed` to assert that it stays closed.
 *
 * The per-item methods are inherited from {@link ExpandableItemsComponent}: `expand` and `collapse`
 * click an item's header only when it is in the other state, `toggle` clicks its header, and
 * `isExpanded` reads `aria-expanded` on its header. `expanded` skips headers that cannot be found
 * rather than failing.
 *
 * @typeParam TConfig - The accordion configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const faq = new Accordion(page.getByTestId('faq'), {
 *     items: { shipping: 'Shipping', returns: 'Returns' },
 * });
 * await faq.expand('shipping');
 * await faq.expectPanelText('shipping', 'Free delivery');
 * await faq.expectOnlyExpanded('shipping');
 * ```
 *
 * @public
 */
export class Accordion<TConfig extends IAccordionConfig> extends ExpandableItemsComponent<
    TConfigItemName<TConfig>,
    TAccordionLocators<TConfig>
> {
    /** The header buttons, by configured item name. */
    public readonly items: TRoleElements<TConfigItems<TConfig>, DisclosureButton>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The item names, in configuration order. */
    protected readonly names: readonly TConfigItemName<TConfig>[];
    /** The items, looked up and checked by name. */
    readonly #group: ItemGroup<TConfigItemName<TConfig>, DisclosureButton>;
    /** Panels that are configured rather than found through `aria-controls`. */
    private readonly panelOverrides: Readonly<Record<string, Element>>;

    /**
     * Creates an accordion from its container and its header names.
     *
     * @param root - The locator for the accordion's outermost element.
     * @param config - The headers, optional panel overrides, and optional extra elements.
     * @throws If `panels` names an item that is not in `items`, or two locator names collide.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IAccordionConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IAccordionConfig, IAccordionConfig>,
    ) {
        for (const name of Object.keys(config.panels ?? {})) {
            if (!(name in config.items)) {
                throw new Error(`Accordion panels.${name} does not match any item in items.`);
            }
        }
        const maps = ITEMS.build<TConfig>(root, config);
        super(root, maps.locators);
        this.items = maps.items;
        this.elements = maps.elements;
        this.#group = maps.group;
        this.names = maps.group.names;
        this.panelOverrides = createElementMap<TElementDefinitions>(
            root,
            config.panels,
            (locator) => new Element(locator),
        ).elements;
    }

    /**
     * Expands every item, in configuration order.
     *
     * @remarks
     * A single-expand accordion closes the previous item on each step, so this rejects there.
     */
    public async expandAll(): Promise<void> {
        for (const name of this.names) {
            await this.expand(name);
        }
        await this.expectOnlyExpanded(this.names);
    }

    /**
     * Asserts that exactly the given items are expanded and every other item is collapsed.
     *
     * @remarks
     * Useful for single-expand accordions: `expectOnlyExpanded('shipping')` also proves that the
     * other items closed. Pass `[]` to assert that all items are collapsed. The accordion must be
     * on the page. Items are checked one after another, in configuration order. To check one item
     * whatever the others are, use {@link Accordion.expectExpanded}.
     *
     * @example
     * ```ts
     * await faq.expectOnlyExpanded(['shipping', 'returns']);
     * await faq.expectOnlyExpanded([]); // everything is collapsed
     * ```
     *
     * @param names - A configured item name, or several in any order.
     * @param options - How long to retry each check.
     * @throws If a name is not configured, or an assertion error if the accordion is missing or
     * an item is in the other state at the timeout.
     */
    public async expectOnlyExpanded(
        names: TConfigItemName<TConfig> | readonly TConfigItemName<TConfig>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        const wanted = typeof names === 'string' ? [names] : names;
        // Types catch this for a typed configuration, but not in JavaScript or for a widened name.
        this.#group.assertConfigured(wanted);
        await expect(this.root, 'Accordion is not on the page').toBeAttached(options);
        for (const name of this.names) {
            if (wanted.includes(name)) {
                await this.expectExpanded(name, options);
            } else {
                await this.expectCollapsed(name, options);
            }
        }
    }

    /**
     * Returns the panel of one item.
     *
     * @remarks
     * A configured `panels` entry wins. Otherwise the header's `aria-controls` id is looked up
     * anywhere on the page, since the panel is usually a sibling of the header rather than a
     * descendant of anything the header owns.
     *
     * @param name - The item name.
     * @returns The panel element.
     * @throws If there is no `panels` entry and the header has no `aria-controls`.
     */
    public async panel(name: TConfigItemName<TConfig>): Promise<Element> {
        const override = this.panelOverrides[name];
        if (override !== undefined) {
            return override;
        }
        const id = await this.item(name).locator.getAttribute('aria-controls');
        if (id === null || id === '') {
            throw new Error(
                `Accordion item "${name}" has no panel: its header has no aria-controls. ` +
                    `Add a panels.${name} entry to the configuration.`,
            );
        }
        return new Element(byId(this.root, id));
    }

    /**
     * Asserts that one item's panel contains some text, retrying until it does or the timeout
     * passes.
     *
     * @remarks
     * For the panel's whole text, use {@link Accordion.expectExactPanelText}.
     *
     * @param name - The item name.
     * @param text - A string (substring match) or a regular expression.
     * @param options - How long to retry.
     * @throws If the item has no panel, or an assertion error if the text is still missing.
     */
    public async expectPanelText(
        name: TConfigItemName<TConfig>,
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await (await this.panel(name)).expectText(text, options);
    }

    /**
     * Asserts the whole text of one item's panel, retrying until it matches.
     *
     * @param name - The item name.
     * @param text - The panel's whole text (ignoring extra whitespace), or a pattern, which
     * matches anywhere in it unless it has `^` and `$`.
     * @param options - How long to retry.
     * @throws If the item has no panel, or an assertion error if the text still differs.
     */
    public async expectExactPanelText(
        name: TConfigItemName<TConfig>,
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await (await this.panel(name)).expectExactText(text, options);
    }

    /**
     * Returns one header button.
     *
     * @param name - The item name.
     * @returns The header button.
     */
    protected item(name: TConfigItemName<TConfig>): DisclosureButton {
        return this.#group.named(name);
    }
}
