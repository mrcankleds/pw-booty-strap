import type { TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a checkbox group.
 *
 * @public
 */
export interface ICheckboxGroupConfig extends IElementsConfig {
    /**
     * The checkboxes. A string is the exact accessible name of a `checkbox` in the group, and a
     * regular expression matches part of it. A raw locator or `(root) => Locator` is also
     * accepted. Required: there is no default.
     */
    readonly checkboxes: TRoleDefinitions;
}

/**
 * Raw locators exposed by a configured checkbox group: each checkbox as `<name>Checkbox`, and each extra
 * element by name.
 *
 * @typeParam TConfig - The checkbox-group configuration.
 * @public
 */
export type TCheckboxGroupLocators<TConfig extends ICheckboxGroupConfig> = TItemLocators<
    TConfigItems<TConfig, 'checkboxes'>,
    'Checkbox',
    TConfigElements<TConfig>
>;
