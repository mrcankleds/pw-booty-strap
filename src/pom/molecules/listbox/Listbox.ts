import { expect, type Locator } from '@playwright/test';
import { Option } from '../../atoms/item/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import {
    BaseComponent,
    expectSelection,
    ItemMapBuilder,
    itemNamed,
    namesWhere,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { IListboxConfig, TListboxLocators } from './types.ts';

/** Builds a listbox's `options` map. */
const ITEMS = new ItemMapBuilder<IListboxConfig, 'options', Option, 'Option'>({
    owner: 'Listbox',
    key: 'options',
    role: 'option',
    suffix: 'Option',
    create: (locator) => new Option(locator),
});

/**
 * A standalone, always-visible WAI-ARIA listbox of options.
 *
 * @remarks
 * `root` is the element with `role="listbox"`. For a single-select listbox, clicking an option
 * selects it. For an `aria-multiselectable` listbox, this component assumes that clicking toggles
 * an option (the common pattern), so it only clicks options that are not yet selected. For a
 * popup listbox opened by a trigger, use {@link CustomSelect} or {@link Combobox}.
 *
 * @example
 * ```ts
 * const sizes = new Listbox(page.getByRole('listbox', { name: 'Sizes' }), {
 *     options: { small: 'Small', large: 'Large' },
 * });
 * await sizes.select('large');
 * await sizes.expectSelected('large');
 * ```
 *
 * @typeParam TConfig - The listbox configuration, inferred from the constructor argument.
 * @public
 */
export class Listbox<TConfig extends IListboxConfig> extends BaseComponent<
    TListboxLocators<TConfig>
> {
    /** Semantic options generated from the configured option map. */
    public readonly options: TRoleElements<TConfigItems<TConfig, 'options'>, Option>;
    /** Semantic extra elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured option names, in declaration order. */
    private readonly names: readonly TConfigItemName<TConfig, 'options'>[];

    /**
     * Creates a listbox from its root and a configuration.
     *
     * @param root - The locator for the `role="listbox"` element.
     * @param config - The options, and optional extra elements.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IListboxConfig>);
    public constructor(root: Locator, config: TInferableConfig<IListboxConfig, IListboxConfig>) {
        const maps = ITEMS.build<TConfig>(root, config, { extra: [['listbox', 'listbox']] });
        super(root, { listbox: root, ...maps.locators });
        this.options = maps.items;
        this.elements = maps.elements;
        this.names = maps.names;
    }

    /**
     * Selects one option by clicking it; does nothing if it is already selected.
     *
     * @remarks
     * In a multiselectable listbox this adds to the selection; it does not clear other options.
     *
     * @param name - The configured option name.
     * @throws A Playwright `TimeoutError` if the option is not actionable in time.
     */
    public async select(name: TConfigItemName<TConfig, 'options'>): Promise<void> {
        if (!(await itemNamed('Listbox', this.options, name).isSelected())) {
            await itemNamed('Listbox', this.options, name).select();
        }
        await itemNamed('Listbox', this.options, name).expectSelected();
    }

    /**
     * Selects several options of a multiselectable listbox, adding to the current selection.
     *
     * @param names - The configured option names.
     * @throws An assertion error if the listbox is not `aria-multiselectable`.
     */
    public async selectMany(names: readonly TConfigItemName<TConfig, 'options'>[]): Promise<void> {
        await this.expectMultiselectable();
        for (const name of names) {
            await this.select(name);
        }
    }

    /**
     * Reads which configured options are selected. Reads once and does not retry.
     *
     * @returns The selected names, in declaration order.
     */
    public async selectedNames(): Promise<TConfigItemName<TConfig, 'options'>[]> {
        return await namesWhere(this.names, async (name) => this.options[name].isSelected());
    }

    /**
     * Asserts that exactly these options are selected and no other configured option is, retrying
     * until it holds.
     *
     * @remarks
     * The listbox must be on the page, so an empty list passes only for a listbox with nothing
     * selected. To check one option whatever the others are, use `options.<name>.expectSelected()`.
     *
     * @example
     * ```ts
     * await toppings.expectSelected(['cheese', 'olives']);
     * await toppings.expectSelected([]); // nothing is selected
     * ```
     *
     * @param names - A configured option name, or several in any order.
     * @param options - How long to retry.
     * @throws An assertion error if the listbox is missing or the selection differs at the timeout.
     */
    public async expectSelected(
        names: TConfigItemName<TConfig, 'options'> | readonly TConfigItemName<TConfig, 'options'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                component: 'Listbox',
                root: this.root,
                noun: 'options',
                state: 'selected',
                names: this.names,
                locate: (name) => this.options[name].locator,
            },
            names,
            options,
        );
    }

    /**
     * Asserts that an option is not selected.
     *
     * @param name - The configured option name.
     * @param options - How long to retry.
     * @throws An assertion error if the option is still selected at the timeout.
     */
    public async expectNotSelected(
        name: TConfigItemName<TConfig, 'options'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect(itemNamed('Listbox', this.options, name).locator).not.toHaveAttribute(
            'aria-selected',
            'true',
            options,
        );
    }

    /**
     * Asserts that the listbox allows several selections (`aria-multiselectable="true"`).
     *
     * @param options - How long to retry.
     * @throws An assertion error if it does not.
     */
    public async expectMultiselectable(options?: TAssertionOptions): Promise<void> {
        await expect(this.root).toHaveAttribute('aria-multiselectable', 'true', options);
    }
}
