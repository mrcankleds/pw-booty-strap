import type { Locator } from '@playwright/test';
import type { TElementInstances, TRoleLocators } from '../../atoms/types.ts';
import {
    assertUniqueLocatorNames,
    BaseComponent,
    expectSelection,
    itemNamed,
    createExtraElements,
    namedSources,
} from '../../base/index.ts';
import type {
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { ISelectConfig, TSelectLocators } from './types.ts';

/** What is read of an option inside the page, where the code has no DOM types. */
interface IPageOption {
    /** The element's tag name, which every element has. */
    readonly tagName: string;
    /** The visible label. Only options have one. */
    readonly label?: string;
}

/**
 * Quotes a value as a CSS string literal.
 *
 * @remarks
 * Unlike `JSON.stringify`, control characters become CSS hex escapes (`\a `, where JSON's `\n`
 * would mean a literal `n`), so values with newlines still match. Backslashes and double quotes are
 * backslash-escaped.
 *
 * @param value - The raw text.
 * @returns The double-quoted CSS string.
 */
function cssString(value: string): string {
    let out = '';
    for (const char of value) {
        const code = char.codePointAt(0) ?? 0;
        if (char === '\\' || char === '"') {
            out += `\\${char}`;
        } else if (code < 0x20 || code === 0x7f) {
            out += `\\${code.toString(16)} `;
        } else {
            out += char;
        }
    }
    return `"${out}"`;
}

/**
 * Locates a native `<option>` by its label, the identity {@link Select.select} uses.
 *
 * @remarks
 * `HTMLOptionElement.label` is the `label` attribute, or the option's text when the attribute is
 * absent or empty, so both forms are matched exactly (whitespace-normalised). The accessible-name
 * `getByRole('option', { name })` lookup is not used because it follows the text, not the label.
 *
 * Newlines are matchable only in the `label` attribute: for text content the browser collapses
 * whitespace in `HTMLOptionElement.label`, so a label with a newline there never equals the raw text.
 *
 * @param root - The `<select>` element.
 * @param label - The exact option label.
 * @returns A locator for the matching option(s).
 */
function optionByLabel(root: Locator, label: string): Locator {
    const quoted = cssString(label);
    return root.locator(
        `option[label=${quoted}], option:is(:not([label]), [label=""]):text-is(${quoted})`,
    );
}

/**
 * A native `<select>` element, driven by stable option names.
 *
 * @remarks
 * `root` is the `<select>` itself. Option identity is the option's `label` (`HTMLOptionElement.label`:
 * the `label` attribute, else its text), matched exactly by {@link Select.select}, {@link Select.selectMany},
 * {@link Select.selectedNames} and {@link Select.expectSelected}; the `value` and any differing text
 * content are not used. For a custom
 * (non-native) select, use {@link CustomSelect}.
 *
 * @example
 * ```ts
 * const country = new Select(page.getByLabel('Country'), {
 *     options: { uk: 'United Kingdom', fr: 'France' },
 * });
 * await country.select('fr');
 * await country.expectSelected('fr');
 * ```
 *
 * @typeParam TConfig - The select configuration, inferred from the constructor argument.
 * @public
 */
export class Select<TConfig extends ISelectConfig> extends BaseComponent<TSelectLocators<TConfig>> {
    /** Additional named content or controls scoped to the `<select>`, from the `elements` map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured option labels, by name. */
    private readonly labels: ReadonlyMap<string, string>;

    /**
     * Creates a select from its `<select>` element and the option labels.
     *
     * @param root - The locator for the `<select>` element.
     * @param config - The option names mapped to visible labels, and optional named `elements`.
     * @throws If an element name clashes with an option locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ISelectConfig>);
    public constructor(root: Locator, config: TInferableConfig<ISelectConfig, ISelectConfig>) {
        const labels = config.options;
        const optionLocators: Record<string, Locator> = {};
        for (const [name, label] of Object.entries(labels)) {
            optionLocators[`${name}Option`] = optionByLabel(root, label);
        }
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Select', [
            ...namedSources('options', config.options, 'Option'),
            ...extra.sources,
        ]);

        // The loop above writes exactly one entry per configured name, with the `Option` suffix.
        super(root, {
            ...(optionLocators as TRoleLocators<TConfigItems<TConfig, 'options'>, 'Option'>),
            ...extra.locators,
        });
        this.elements = extra.elements;
        this.labels = new Map(Object.entries(labels));
    }

    /**
     * Selects one option by its configured name, replacing any previous selection.
     *
     * @param name - The configured option name.
     * @param options - Playwright's options for `selectOption`.
     * @throws A Playwright `TimeoutError` if the option cannot be selected in time.
     */
    public async select(
        name: TConfigItemName<TConfig, 'options'>,
        options?: TActionOptions<'selectOption'>,
    ): Promise<void> {
        await this.root.selectOption({ label: this.label(name) }, options);
    }

    /**
     * Selects several options of a `multiple` select, replacing any previous selection.
     *
     * @param names - The configured option names; an empty list clears the selection.
     * @param options - Playwright's options for `selectOption`.
     * @throws A Playwright `TimeoutError` if the options cannot be selected in time.
     */
    public async selectMany(
        names: readonly TConfigItemName<TConfig, 'options'>[],
        options?: TActionOptions<'selectOption'>,
    ): Promise<void> {
        await this.root.selectOption(
            names.map((name) => ({ label: this.label(name) })),
            options,
        );
    }

    /**
     * Reads which configured option is selected, by option label. Reads once and does not retry.
     *
     * @remarks
     * For a `multiple` select this is the first selected option in declaration order; use
     * {@link Select.selectedNames} to read them all.
     *
     * @returns The configured name, or `undefined` when nothing configured is selected.
     */
    public async selectedName(): Promise<TConfigItemName<TConfig, 'options'> | undefined> {
        const [first] = await this.selectedNames();
        return first;
    }

    /**
     * Reads which configured options are selected, by option label. Reads once and does not retry.
     *
     * @returns The selected names in declaration order; empty when nothing configured is selected.
     */
    public async selectedNames(): Promise<TConfigItemName<TConfig, 'options'>[]> {
        const selected = await this.selectedLabels();
        return this.names().filter((name) => selected.includes(this.label(name)));
    }

    /**
     * Asserts that exactly these options are selected and no other configured option is, retrying
     * until it holds.
     *
     * @remarks
     * Works for single and `multiple` selects. Options are found by label, as {@link Select.select}
     * finds them, so `value` attributes and text content do not matter. Options that are not
     * configured, such as a placeholder, are ignored. The `<select>` must be on the page, and each
     * configured label must match exactly one option.
     *
     * @example
     * ```ts
     * await country.expectSelected('fr');
     * await tags.expectSelected(['alpha', 'gamma']);
     * await tags.expectSelected([]); // nothing configured is selected
     * ```
     *
     * @param names - A configured option name, or several in any order.
     * @param options - How long to retry.
     * @throws An assertion error if the select is missing or the selection differs at the timeout.
     */
    public async expectSelected(
        names: TConfigItemName<TConfig, 'options'> | readonly TConfigItemName<TConfig, 'options'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                component: 'Select',
                root: this.root,
                noun: 'options',
                state: 'selected',
                names: this.names(),
                locate: (name) => optionByLabel(this.root, this.label(name)),
            },
            names,
            options,
        );
    }

    /**
     * Reads the labels of the currently selected options, in document order.
     *
     * @returns The `HTMLOptionElement.label` of each selected option.
     */
    private async selectedLabels(): Promise<string[]> {
        const labels: string[] = await this.root
            .locator('option:checked')
            .evaluateAll((options: readonly IPageOption[]) =>
                options.map((option) => option.label ?? ''),
            );
        return labels;
    }

    /**
     * The configured label of an option.
     *
     * @param name - The configured option name.
     * @returns The visible label.
     */
    private label(name: TConfigItemName<TConfig, 'options'>): string {
        // `itemNamed` explains an unknown name, which types reject but JavaScript does not.
        return itemNamed('Select', Object.fromEntries(this.labels), name);
    }

    /**
     * The configured option names, in declaration order.
     *
     * @returns The names.
     */
    private names(): TConfigItemName<TConfig, 'options'>[] {
        // `Object.keys` loses the key type; the names are exactly the keys of the configured map.
        return [...this.labels.keys()] as TConfigItemName<TConfig, 'options'>[];
    }
}
