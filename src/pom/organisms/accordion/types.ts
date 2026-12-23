import type { TElementDefinition, TRoleDefinitions, TRoleName } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Panel overrides for the items of an accordion, keyed by item name.
 *
 * @typeParam TItems - The accordion's item definitions.
 * @public
 */
export type TAccordionPanelDefinitions<TItems extends TRoleDefinitions> = Readonly<
    Partial<Record<TRoleName<TItems>, TElementDefinition>>
>;

/**
 * Configuration used to construct an accordion.
 *
 * @remarks
 * `items` is always required. `elements` is optional.
 *
 * @public
 */
export interface IAccordionConfig extends IElementsConfig {
    /**
     * The header buttons, by stable name. A string is the button's exact accessible name, and a
     * regular expression matches part of it; a raw locator or `(root) => Locator` is also
     * accepted.
     * Required: there is no default.
     */
    readonly items: TRoleDefinitions;
    /**
     * Panels, by item name, for applications whose headers have no `aria-controls`. An item
     * without an override finds its panel through `aria-controls`.
     * Each value is a raw locator or `(root) => Locator`. Optional: when omitted, every panel is
     * found through its header's `aria-controls`, and `panel()` throws for a header without it.
     */
    readonly panels?: TAccordionPanelDefinitions<TRoleDefinitions>;
}

/**
 * Raw locators exposed by a configured accordion: each header as `<name>Trigger`, plus the
 * configured elements by name.
 *
 * @typeParam TConfig - The accordion configuration.
 * @public
 */
export type TAccordionLocators<TConfig extends IAccordionConfig> = TItemLocators<
    TConfigItems<TConfig>,
    'Trigger',
    TConfigElements<TConfig>
>;
