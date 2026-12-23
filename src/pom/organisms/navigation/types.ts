import type { TRoleDefinitions, TRoleLocators } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a navigation.
 *
 * @remarks
 * `links` is always required. `sections` and `elements` are optional.
 *
 * @public
 */
export interface INavigationConfig extends IElementsConfig {
    /**
     * The links, by stable name. A string is the link's exact accessible name, and a regular
     * expression matches part of it. A raw locator or `(root) => Locator` is also accepted.
     * Required: there is no default.
     */
    readonly links: TRoleDefinitions;
    /**
     * The disclosure buttons that expand groups of links, by stable name. A string is the
     * button's exact accessible name, and a regular expression matches part of it.
     * A raw locator or `(root) => Locator` is also accepted. Optional, with no default: when
     * omitted, the navigation has no sections and the section methods have no names to accept.
     */
    readonly sections?: TRoleDefinitions;
}

/**
 * Raw locators exposed by a configured navigation: each link as `<name>Link`, each section as
 * `<name>Trigger`, plus the configured elements by name.
 *
 * @typeParam TConfig - The navigation configuration.
 * @public
 */
export type TNavigationLocators<TConfig extends INavigationConfig> = TItemLocators<
    TConfigItems<TConfig, 'links'>,
    'Link',
    TConfigElements<TConfig>
> &
    TRoleLocators<TConfigItems<TConfig, 'sections'>, 'Trigger'>;
