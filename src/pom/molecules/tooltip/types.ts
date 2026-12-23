import type { Locator } from '@playwright/test';
import type { TButtonDefinition, TElementLocators } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements } from '../../base/index.ts';

/**
 * Configuration for a {@link Tooltip}.
 *
 * @public
 */
export interface ITooltipConfig extends IElementsConfig {
    /**
     * The element that shows the tooltip. A string is the exact accessible name of a button
     * anywhere on the page, and a regular expression matches part of it. A raw locator, or a
     * resolver that receives the tooltip root, is also accepted.
     */
    readonly trigger: TButtonDefinition;
}

/**
 * Raw locators exposed by a configured tooltip, plus each configured element under its own name.
 *
 * @typeParam TConfig - The tooltip configuration.
 * @public
 */
export type TTooltipLocators<TConfig extends ITooltipConfig> = Readonly<{
    /** The locator for the trigger. */
    trigger: Locator;
}> &
    TElementLocators<TConfigElements<TConfig>>;
