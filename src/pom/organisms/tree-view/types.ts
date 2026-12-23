import type { Locator } from '@playwright/test';
import type { TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a tree view.
 *
 * @public
 */
export interface ITreeViewConfig extends IElementsConfig {
    /**
     * The tree items, by stable name, at any depth. A string is the item's exact accessible name,
     * and a regular expression matches part of it. A raw locator or `(root) => Locator` is also
     * accepted.
     * Required: there is no default.
     */
    readonly items: TRoleDefinitions;
    /**
     * Finds what expands and collapses an item, given that item, for trees where clicking the
     * item does something else. Defaults to the item itself. In nested markup use `.first()`, so
     * that a parent finds its own control rather than a child's.
     * Accepts a function from the item locator to the control locator. Optional.
     */
    readonly toggle?: (item: Locator) => Locator;
}

/**
 * Raw locators exposed by a configured tree view: each item as `<name>Item`, plus the configured
 * elements by name.
 *
 * @typeParam TConfig - The tree view configuration.
 * @public
 */
export type TTreeViewLocators<TConfig extends ITreeViewConfig> = TItemLocators<
    TConfigItems<TConfig>,
    'Item',
    TConfigElements<TConfig>
>;
