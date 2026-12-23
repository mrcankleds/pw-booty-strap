import type { Locator } from '@playwright/test';
import type { TPartDefinition, TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a tab component.
 *
 * @remarks
 * `tabs` is always required. `elements` is optional.
 *
 * @public
 */
export interface ITabsConfig extends IElementsConfig {
    /**
     * The tabs of the tab list. A string is the exact accessible name of a `tab` in the tab list,
     * and a regular expression matches part of it.
     * A raw locator or `(tabList) => Locator` is also accepted. Required: there is no default.
     */
    readonly tabs: TRoleDefinitions;
    /**
     * Overrides the tab list; defaults to `root.getByRole('tablist')`.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly tabList?: TPartDefinition;
    /**
     * Overrides the visible tab panel; defaults to `root.getByRole('tabpanel')`.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly panel?: TPartDefinition;
}

/**
 * Raw locators exposed by a configured tab component: the parts below, each tab as `<name>Tab`, and
 * each extra element by name.
 *
 * @typeParam TConfig - The tabs configuration.
 * @public
 */
export type TTabsLocators<TConfig extends ITabsConfig> = Readonly<{
    /** The tab list. */
    tabList: Locator;
    /** The visible tab panel: `root.getByRole('tabpanel')`, as hidden panels leave the accessibility tree. */
    activePanel: Locator;
}> &
    TItemLocators<TConfigItems<TConfig, 'tabs'>, 'Tab', TConfigElements<TConfig>>;
