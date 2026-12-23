import type { Locator } from '@playwright/test';
import type {
    TButtonDefinition,
    TElementLocators,
    TPartDefinition,
    TRoleDefinitions,
    TRoleLocators,
} from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements, TConfigItems } from '../../base/index.ts';

/**
 * Configuration used to construct a menu button and its popup.
 *
 * @remarks
 * `items`, `checkItems`, `radioItems` and `elements` (named popup content such as groups or
 * separators, scoped to the popup) are all optional.
 *
 * @public
 */
export interface IMenuConfig extends IElementsConfig {
    /**
     * The accessible name, raw locator, or root-scoped resolver for the menu button.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it. Required: there is no default.
     */
    readonly trigger: TButtonDefinition;
    /**
     * The popup, as a raw locator or a resolver that receives `root`.
     *
     * @remarks
     * Defaults to `root.page().getByRole('menu')`, because popups are usually portalled outside
     * `root`. Supply this when several menus can be open at once.
     * Optional: when omitted, the default applies.
     */
    readonly menu?: TPartDefinition;
    /**
     * Plain `menuitem` entries, scoped to the popup.
     * A string is the exact accessible name of a `menuitem`, and a regular expression
     * matches part of it. A raw locator or a resolver that receives the popup is also accepted.
     *
     * Optional, with no default: when omitted, there are no plain items.
     */
    readonly items?: TRoleDefinitions;
    /**
     * `menuitemcheckbox` entries, scoped to the popup.
     * A string is the exact accessible name of a `menuitemcheckbox`, and a regular expression
     * matches part of it. A raw locator or a resolver that receives the popup is also accepted.
     * Optional, with no default: when omitted, there are no checkbox items.
     */
    readonly checkItems?: TRoleDefinitions;
    /**
     * `menuitemradio` entries, scoped to the popup.
     * A string is the exact accessible name of a `menuitemradio`, and a regular expression
     * matches part of it. A raw locator or a resolver that receives the popup is also accepted.
     * Optional, with no default: when omitted, there are no radio items.
     */
    readonly radioItems?: TRoleDefinitions;
}

/**
 * Raw locators exposed by a configured menu: the parts below, each item as `<name>Item`, and each
 * extra element by name.
 *
 * @typeParam TConfig - The menu configuration.
 * @public
 */
export type TMenuLocators<TConfig extends IMenuConfig> = Readonly<{
    /** The locator for the menu button. */
    triggerButton: Locator;
    /** The locator for the popup. */
    menu: Locator;
}> &
    TRoleLocators<TConfigItems<TConfig>, 'Item'> &
    TRoleLocators<TConfigItems<TConfig, 'checkItems'>, 'Item'> &
    TRoleLocators<TConfigItems<TConfig, 'radioItems'>, 'Item'> &
    TElementLocators<TConfigElements<TConfig>>;
