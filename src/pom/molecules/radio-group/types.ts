import type { TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a radio group.
 *
 * @public
 */
export interface IRadioGroupConfig extends IElementsConfig {
    /**
     * The radios. A string is the exact accessible name of a `radio` in the group, and a
     * regular expression matches part of it. A raw locator or `(root) => Locator` is also
     * accepted. Required: there is no default.
     */
    readonly radios: TRoleDefinitions;
}

/**
 * Raw locators exposed by a configured radio group: each radio as `<name>Radio`, and each extra
 * element by name.
 *
 * @typeParam TConfig - The radio-group configuration.
 * @public
 */
export type TRadioGroupLocators<TConfig extends IRadioGroupConfig> = TItemLocators<
    TConfigItems<TConfig, 'radios'>,
    'Radio',
    TConfigElements<TConfig>
>;
