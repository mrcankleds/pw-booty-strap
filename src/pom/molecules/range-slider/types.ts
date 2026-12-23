import type { TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a range slider.
 *
 * @remarks
 * `thumbs` is always required. `elements` is optional.
 *
 * @public
 */
export interface IRangeSliderConfig extends IElementsConfig {
    /**
     * The thumbs: ARIA `slider` elements or native `<input type="range">`. A string is the exact
     * accessible name of a slider in the component, and a regular expression matches part of it.
     * A raw locator or `(root) => Locator` is also accepted. Required: there is no default.
     */
    readonly thumbs: TRoleDefinitions;
}

/**
 * The value of every configured thumb, by name.
 *
 * @typeParam TConfig - The range slider configuration.
 * @public
 */
export type TRangeSliderValues<TConfig extends IRangeSliderConfig> = Readonly<
    Record<TConfigItemName<TConfig, 'thumbs'>, number>
>;

/**
 * Raw locators exposed by a configured range slider: each thumb as `<name>Thumb`, and each extra
 * element by name.
 *
 * @typeParam TConfig - The range slider configuration.
 * @public
 */
export type TRangeSliderLocators<TConfig extends IRangeSliderConfig> = TItemLocators<
    TConfigItems<TConfig, 'thumbs'>,
    'Thumb',
    TConfigElements<TConfig>
>;
