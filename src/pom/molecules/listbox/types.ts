import type { Locator } from '@playwright/test';
import type { TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a listbox.
 *
 * @public
 */
export interface IListboxConfig extends IElementsConfig {
    /**
     * The options. A string is the exact accessible name of an `option` inside the listbox, and a
     * regular expression matches part of it. A raw locator or `(listbox) => Locator` is also
     * accepted. Required: there is no default.
     */
    readonly options: TRoleDefinitions;
}

/**
 * Raw locators exposed by a configured listbox: `listbox`, each option as `<name>Option`, and each
 * extra element by name.
 *
 * @typeParam TConfig - The listbox configuration.
 * @public
 */
export type TListboxLocators<TConfig extends IListboxConfig> = Readonly<{
    /** The listbox itself. */
    listbox: Locator;
}> &
    TItemLocators<TConfigItems<TConfig, 'options'>, 'Option', TConfigElements<TConfig>>;
