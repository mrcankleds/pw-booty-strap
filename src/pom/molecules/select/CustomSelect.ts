import { expect, type Locator } from '@playwright/test';
import { DisclosureButton } from '../../atoms/button/index.ts';
import { Element } from '../../atoms/Element.ts';
import { Option } from '../../atoms/item/index.ts';
import type { TElementInstances, TRoleDefinition, TRoleElements } from '../../atoms/types.ts';
import { isAccessibleName, EXPANDED_ATTRIBUTE } from '../../atoms/util.ts';
import {
    ExpandableComponent,
    expectSelection,
    ItemMapBuilder,
    itemNamed,
    resolveComboboxControl,
    resolvePopup,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { ICustomSelectConfig, TCustomSelectLocators } from './types.ts';

/** Builds a custom select's `options` map, resolved inside its popup listbox. */
const OPTIONS = new ItemMapBuilder<ICustomSelectConfig, 'options', Option, 'Option'>({
    owner: 'CustomSelect',
    key: 'options',
    role: 'option',
    suffix: 'Option',
    create: (locator) => new Option(locator),
});

/**
 * A WAI-ARIA select-only combobox: a trigger that opens a popup listbox of options.
 *
 * @remarks
 * Open state is read from the trigger's `aria-expanded`, not from the listbox, so it works for
 * popups that stay in the DOM. The listbox defaults to a page-wide lookup because popups are
 * usually portalled outside `root`. For a native `<select>`, use {@link Select}.
 *
 * @example
 * ```ts
 * const size = new CustomSelect(page.getByTestId('size'), {
 *     options: { small: 'Small', large: 'Large' },
 * });
 * await size.select('large');
 * await size.expectSelected('large');
 * ```
 *
 * @typeParam TConfig - The custom select configuration, inferred from the constructor argument.
 * @public
 */
export class CustomSelect<TConfig extends ICustomSelectConfig> extends ExpandableComponent<
    TCustomSelectLocators<TConfig>
> {
    /** The combobox trigger. */
    public readonly trigger: DisclosureButton;
    /** The popup listbox. */
    public readonly listbox: Element;
    /** Semantic options generated from the configured option map. */
    public readonly options: TRoleElements<TConfigItems<TConfig, 'options'>, Option>;
    /** Additional named content or controls scoped to `root`, from the `elements` map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured option names, in declaration order. */
    private readonly names: readonly TConfigItemName<TConfig, 'options'>[];

    /** The configured option definitions, by name. */
    private readonly definitions: ReadonlyMap<string, TRoleDefinition>;

    /**
     * Creates a custom select from its wrapper and a configuration.
     *
     * @param root - The locator for the element that contains the trigger.
     * @param config - The options, optional trigger and listbox overrides, and optional named
     *     `elements`.
     * @throws If a button or element name clashes with another locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ICustomSelectConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<ICustomSelectConfig, ICustomSelectConfig>,
    ) {
        const trigger = resolveComboboxControl(root, config.trigger);
        const listbox = resolvePopup(root, 'listbox', config.listbox);
        const maps = OPTIONS.build<TConfig>(root, config, {
            scope: listbox,
            extra: [
                ['trigger', 'trigger'],
                ['listbox', 'listbox'],
            ],
        });

        super(root, { trigger, listbox, ...maps.locators });
        this.elements = maps.elements;
        this.trigger = new DisclosureButton(trigger);
        this.listbox = new Element(listbox);
        this.options = maps.items;
        this.names = maps.names;
        this.definitions = new Map(Object.entries(config.options));
    }

    /**
     * The trigger, whose `aria-expanded` is the open state.
     *
     * @returns The trigger locator.
     */
    protected override get control(): Locator {
        return this.trigger.locator;
    }

    /**
     * The popup listbox.
     *
     * @returns The listbox locator.
     */
    protected override get popup(): Locator {
        return this.locators.listbox;
    }

    /**
     * Opens the listbox if needed, clicks an option and asserts that the listbox closed.
     *
     * @param name - The configured option name.
     * @throws A Playwright `TimeoutError` if the option is not actionable, or an assertion error
     * if the listbox stays open.
     */
    public async select(name: TConfigItemName<TConfig, 'options'>): Promise<void> {
        await this.open();
        await itemNamed('CustomSelect', this.options, name).select();
        await this.expectClosed();
    }

    /**
     * Asserts that exactly these options are selected, retrying until it holds. It never opens or
     * closes the popup.
     *
     * @remarks
     * Which state is read depends on what is asked:
     *
     * - One name, defined by an accessible name: the trigger's text. A string must equal the whole
     *   text (whitespace-normalised, so `York` does not match `New York`), and a regular
     *   expression must match it. This works while closed, and for widgets that never set
     *   `aria-selected`
     * - Anything else (a locator or resolver definition, several names, or an empty list): each
     *   option's `aria-selected`. Options can only be read while the popup is open, so call
     *   {@link CustomSelect.open} first. No other configured option may be selected
     *
     * If the trigger shows more than the option's label, such as `Size: Large`, a string definition
     * does not match it. Open the popup and use `options.<name>.expectSelected()` instead.
     *
     * @example
     * ```ts
     * await size.expectSelected('large'); // reads the trigger
     *
     * await toppings.open();
     * await toppings.expectSelected(['cheese', 'olives']); // reads aria-selected
     * ```
     *
     * @param names - A configured option name, or several in any order.
     * @param options - How long to retry each check.
     * @throws An assertion error if the custom select is missing, the popup is closed when its
     * options must be read, or the selection differs at the timeout.
     */
    public async expectSelected(
        names: TConfigItemName<TConfig, 'options'> | readonly TConfigItemName<TConfig, 'options'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        const wanted = typeof names === 'string' ? [names] : names;
        // An unknown name skips the checks below, so that `expectSelection` reports it at once.
        if (wanted.every((name) => this.names.includes(name))) {
            await expect(this.control, 'CustomSelect is not on the page').toBeAttached(options);
            const [first, ...others] = wanted;
            const definition = first === undefined ? undefined : this.definitions.get(first);
            if (others.length === 0 && isAccessibleName(definition)) {
                await expect(this.control).toHaveText(definition, options);
                return;
            }
            await expect(
                this.control,
                'CustomSelect is closed, so its options cannot be read. Call open() first.',
            ).toHaveAttribute(EXPANDED_ATTRIBUTE, 'true', options);
        }
        await expectSelection(
            {
                component: 'CustomSelect',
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
}
