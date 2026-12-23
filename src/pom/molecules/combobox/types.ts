import type { Locator } from '@playwright/test';
import type { TElementLocators, TRoleDefinition, TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct an editable combobox with a listbox popup.
 *
 * @remarks
 * `options` is optional: omit it for dynamic results and use `selectText` instead.
 *
 * @public
 */
export interface IComboboxConfig extends IElementsConfig {
    /**
     * The known options. A string is the exact accessible name of an `option` inside the listbox,
     * and a regular expression matches part of it. A raw locator or `(listbox) => Locator` is also
     * accepted. Optional, with no default: when omitted, there are no named options.
     */
    readonly options?: TRoleDefinitions;
    /**
     * Overrides the input; defaults to `root.getByRole('combobox')`. Pass `(root) => root` when
     * `root` is itself the input.
     * A string is the exact accessible name of a `combobox` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted.
     * Optional.
     */
    readonly input?: TRoleDefinition;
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
 * Raw locators exposed by a configured combobox: `input`, `listbox`, each option as
 * `<name>Option`, each button as `<name>Button` and each element under its own name.
 *
 * @typeParam TConfig - The combobox configuration.
 * @public
 */
export type TComboboxLocators<TConfig extends IComboboxConfig> = Readonly<{
    /** The editable combobox input. */
    input: Locator;
    /** The popup listbox. */
    listbox: Locator;
}> &
    TItemLocators<TConfigItems<TConfig, 'options'>, 'Option', TConfigElements<TConfig>> &
    TElementLocators<TConfigElements<TConfig>>;
