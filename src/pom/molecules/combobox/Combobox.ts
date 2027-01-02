import { expect, type Locator } from '@playwright/test';
import { Element } from '../../atoms/Element.ts';
import { Option } from '../../atoms/item/index.ts';
import { TextInput } from '../../atoms/form/index.ts';
import type { TAccessibleName, TElementInstances, TRoleElements } from '../../atoms/types.ts';
import {
    ExpandableComponent,
    ItemMapBuilder,
    resolveComboboxControl,
    resolvePopup,
} from '../../base/index.ts';
import type {
    ItemGroup,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import type { IComboboxConfig, TComboboxLocators } from './types.ts';

/** Builds a combobox's `options` map, resolved inside its popup listbox. */
const OPTIONS = new ItemMapBuilder<IComboboxConfig, 'options', Option, 'Option'>({
    owner: 'Combobox',
    key: 'options',
    role: 'option',
    suffix: 'Option',
    create: (locator) => new Option(locator),
});

/**
 * An editable WAI-ARIA combobox: a text input that opens a popup listbox of suggestions.
 *
 * @remarks
 * Open state is read from the input's `aria-expanded`. The listbox defaults to a page-wide lookup
 * because popups are usually portalled outside `root`. Configure `options` for known, named
 * suggestions and use {@link Combobox.selectText} for dynamic results. For a select-only combobox
 * (no typing), use {@link CustomSelect}.
 *
 * @example
 * ```ts
 * const fruit = new Combobox(page.getByTestId('fruit'), {
 *     options: { apple: 'Apple', banana: 'Banana' },
 * });
 * await fruit.search('ban');
 * await fruit.select('banana');
 * await fruit.expectValue('Banana');
 * ```
 *
 * @typeParam TConfig - The combobox configuration, inferred from the constructor argument.
 * @public
 */
export class Combobox<
    TConfig extends IComboboxConfig = TUnnamedConfig<IComboboxConfig>,
> extends ExpandableComponent<TComboboxLocators<TConfig>> {
    /** The editable combobox input. */
    public readonly input: TextInput;
    /** The popup listbox. */
    public readonly listbox: Element;
    /** Semantic options generated from the configured option map. */
    public readonly options: TRoleElements<TConfigItems<TConfig, 'options'>, Option>;
    /** Additional named content or controls scoped to `root`, from the `elements` map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The options, looked up and checked by name. */
    readonly #group: ItemGroup<TConfigItemName<TConfig, 'options'>, Option>;

    /**
     * Creates a combobox with no configuration: the input and listbox are found by role and there
     * are no named options.
     *
     * @param root - The locator for the element that contains the input, or for the input itself.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a combobox from its wrapper and a configuration.
     *
     * @param root - The locator for the element that contains the input, or for the input itself.
     * @param config - Optional named options, optional input and listbox overrides, and optional
     *     extra `elements`.
     * @throws If a button or element name clashes with another locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IComboboxConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IComboboxConfig, IComboboxConfig> = {},
    ) {
        const input = resolveComboboxControl(root, config.input);
        const listbox = resolvePopup(root, 'listbox', config.listbox);
        const maps = OPTIONS.build<TConfig>(root, config, {
            scope: listbox,
            extra: [
                ['input', 'input'],
                ['listbox', 'listbox'],
            ],
        });

        super(root, { input, listbox, ...maps.locators });
        this.input = new TextInput(input);
        this.listbox = new Element(listbox);
        this.options = maps.items;
        this.elements = maps.elements;
        this.#group = maps.group;
    }

    /**
     * Types text key by key, as a user would.
     *
     * @remarks
     * Appends to the current text. Use {@link Combobox.search} to replace it. It does not wait for
     * the listbox, which may stay closed when nothing matches: {@link Combobox.select} and
     * {@link Combobox.expectOptions} wait for it themselves.
     *
     * @param text - The text to type.
     */
    public async type(text: string): Promise<void> {
        await this.input.locator.pressSequentially(text);
    }

    /**
     * Replaces the input's text, without waiting for the listbox.
     *
     * @remarks
     * Clears the input, then types key by key, because comboboxes that filter on key events never
     * see a plain `fill`. When nothing should match, check with `expectClosed` or
     * `expectOptionCount(0)`, whichever the combobox does.
     *
     * @param text - The search text.
     */
    public async search(text: string): Promise<void> {
        await this.input.fill('');
        await this.type(text);
    }

    /**
     * The input, whose `aria-expanded` is the open state.
     *
     * @returns The input locator.
     */
    protected override get control(): Locator {
        return this.input.locator;
    }

    /**
     * The popup listbox.
     *
     * @returns The listbox locator.
     */
    protected override get popup(): Locator {
        return this.locators.listbox;
    }

    /** Presses Escape in the input, which owns the listbox's keyboard handling. */
    protected override async dismiss(): Promise<void> {
        await this.input.press('Escape');
    }

    /**
     * Opens the listbox if needed, clicks a configured option and asserts that the listbox closed.
     *
     * @param name - The configured option name.
     * @throws A Playwright `TimeoutError` if the option is not actionable, or an assertion error
     * if the listbox stays open.
     */
    public async select(name: TConfigItemName<TConfig, 'options'>): Promise<void> {
        await this.open();
        await this.#group.named(name).select();
        await this.expectClosed();
    }

    /**
     * Opens the listbox if needed, clicks the option with this accessible name and asserts that
     * the listbox closed. Use for dynamic results that are not in the configured options.
     *
     * @param text - A string is the option's exact accessible name, and a regular expression
     * matches part of it. It must match one option only.
     * @throws A Playwright `TimeoutError` if no such option is actionable, or an assertion error
     * if the listbox stays open.
     */
    public async selectText(text: TAccessibleName): Promise<void> {
        await this.open();
        await this.locators.listbox.getByRole('option', { name: text, exact: true }).click();
        await this.expectClosed();
    }

    /**
     * Asserts the input's current value.
     *
     * @param text - The exact value, or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the value differs at the timeout.
     */
    public async expectValue(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expect(this.input.locator).toHaveValue(text, options);
    }

    /**
     * Asserts how many options the listbox currently shows.
     *
     * @remarks
     * The listbox must exist, so zero cannot pass on a page without it. The default listbox is
     * found by role, so one that is hidden does not count as existing.
     *
     * @param count - The expected number of options.
     * @param options - How long to retry each check.
     * @throws An assertion error if the listbox is missing or the count differs at the timeout.
     */
    public async expectOptionCount(count: number, options?: TAssertionOptions): Promise<void> {
        await expect(this.locators.listbox, 'Combobox listbox is not on the page').toBeAttached(
            options,
        );
        await expect(this.locators.listbox.getByRole('option')).toHaveCount(count, options);
    }

    /**
     * Asserts that the listbox shows exactly these configured options, in any order.
     *
     * @param names - The configured option names that should be visible.
     * @param options - How long to retry each check.
     * @throws An assertion error if the listbox is missing, or the count or any option's
     * visibility differs at the timeout.
     */
    public async expectOptions(
        names: readonly TConfigItemName<TConfig, 'options'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.expectOptionCount(names.length, options);
        for (const name of names) {
            await expect(this.#group.named(name).locator).toBeVisible(options);
        }
    }
}
