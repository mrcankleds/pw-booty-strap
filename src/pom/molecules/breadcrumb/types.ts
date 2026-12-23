import type { TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a breadcrumb.
 *
 * @remarks
 * Both maps are optional.
 *
 * @public
 */
export interface IBreadcrumbConfig extends IElementsConfig {
    /**
     * Named trail links. A string is the exact accessible name of a `link` in the landmark, and
     * a regular expression matches part of it.
     * A raw locator or `(root) => Locator` is also accepted. Optional, with no default: when
     * omitted, there are no named links, and `navigateToText` still follows any link.
     */
    readonly links?: TRoleDefinitions;
}

/**
 * Raw locators exposed by a configured breadcrumb: each link as `<name>Link`, plus the configured
 * elements by name.
 *
 * @typeParam TConfig - The breadcrumb configuration.
 * @public
 */
export type TBreadcrumbLocators<TConfig extends IBreadcrumbConfig> = TItemLocators<
    TConfigItems<TConfig, 'links'>,
    'Link',
    TConfigElements<TConfig>
>;
