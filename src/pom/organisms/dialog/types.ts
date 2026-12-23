import type { Locator } from '@playwright/test';
import type { TButtonDefinition, TElementLocators } from '../../atoms/types.ts';
import type {
    IContentPartsConfig,
    IElementsConfig,
    TConfigElements,
    TPartLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a dialog's standard controls.
 *
 * @public
 */
export interface IDialogConfig extends IElementsConfig, IContentPartsConfig {
    /**
     * The accessible name, raw locator, or root-scoped resolver for the close control.
     * A string is the exact accessible name of a `button` inside the dialog, and a regular
     * expression matches part of it. Required: there is no default.
     */
    readonly closeButton: TButtonDefinition;
}

/**
 * Raw locators exposed by a configured dialog.
 *
 * @typeParam TConfig - The dialog configuration.
 * @public
 */
export type TDialogLocators<TConfig extends IDialogConfig> = Readonly<{
    /** The locator for the required close control. */
    closeButton: Locator;
}> &
    TPartLocators<keyof IContentPartsConfig> &
    TElementLocators<TConfigElements<TConfig>>;
