import type { Locator } from '@playwright/test';
import type {
    TElementLocators,
    TRoleDefinition,
    TRoleDefinitions,
    TRoleLocators,
} from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Stable option names mapped to the exact visible label of each native `<option>`.
 *
 * @public
 */
export type TSelectOptionLabels = Readonly<Record<string, string>>;

/**
 * Configuration used to construct a native select.
 *
 * @public
 */
export interface ISelectConfig extends IElementsConfig {
    /**
     * The options of the `<select>`: each name maps to the option's exact visible label.
     * Accepts strings only. Required: there is no default.
     */
    readonly options: TSelectOptionLabels;
}

/**
 * Raw locators exposed by a configured native select: each option as `<name>Option`, plus each
 * configured element under its own name.
 *
 * @typeParam TConfig - The select configuration.
 * @public
 */
export type TSelectLocators<TConfig extends ISelectConfig> = TRoleLocators<
    TConfigItems<TConfig, 'options'>,
    'Option'
> &
    TElementLocators<TConfigElements<TConfig>>;

/**
 * Configuration used to construct a WAI-ARIA select-only combobox.
 *
 * @public
 */
export interface ICustomSelectConfig extends IElementsConfig {
    /**
     * The options. A string is the exact accessible name of an `option` inside the listbox, and a
     * regular expression matches part of it. A raw locator or `(listbox) => Locator` is also
     * accepted. Required: there is no default.
     */
    readonly options: TRoleDefinitions;
    /**
     * Overrides the trigger; defaults to the `combobox` inside the root, or to the root itself.
     * A string is the exact accessible name of a `combobox` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted.
     * Optional.
     */
    readonly trigger?: TRoleDefinition;
    /**
     * The popup listbox. A string is its exact accessible name and a regular expression matches
     * part of it, both searched page-wide; a locator is used as given and a resolver receives
     * `root`.
     *
     * @remarks
     * Defaults to `root.page().getByRole('listbox')`, because popups are usually portalled outside
     * `root`. Supply this when several listboxes can be open at once.
     * Optional: when omitted, the default applies.
     */
    readonly listbox?: TRoleDefinition;
}

/**
 * Raw locators exposed by a configured custom select: `trigger`, `listbox`, each option as
 * `<name>Option`, each button as `<name>Button` and each element under its own name.
 *
 * @typeParam TConfig - The custom select configuration.
 * @public
 */
export type TCustomSelectLocators<TConfig extends ICustomSelectConfig> = Readonly<{
    /** The combobox trigger. */
    trigger: Locator;
    /** The popup listbox. */
    listbox: Locator;
}> &
    TItemLocators<TConfigItems<TConfig, 'options'>, 'Option', TConfigElements<TConfig>> &
    TElementLocators<TConfigElements<TConfig>>;
