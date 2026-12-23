import type { Locator } from '@playwright/test';
import type { TButtonDefinition, TElementLocators, TPartDefinition } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements } from '../../base/index.ts';

/**
 * Configuration used to construct an alert dialog's controls.
 *
 * @public
 */
export interface IAlertDialogConfig extends IElementsConfig {
    /**
     * The accessible name, raw locator or root-scoped resolver for the confirming action.
     * A string is the exact accessible name of a `button` inside the dialog, and a regular
     * expression matches part of it. Required: there is no default.
     */
    readonly confirmButton: TButtonDefinition;
    /**
     * The control that dismisses the dialog without acting; omit for an acknowledge-only alert.
     * A string is the exact accessible name of a `button` inside the dialog, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. There is no default: when omitted, `cancel()` throws
     * and `locators.cancelButton` is absent.
     */
    readonly cancelButton?: TButtonDefinition;
    /**
     * The message element. When omitted, the element that the dialog's `aria-describedby` points at
     * is used, so a dialog without that attribute needs this override to read its message.
     * Accepts a raw locator or a `(root) => Locator` resolver.
     */
    readonly message?: TPartDefinition;
}

/**
 * Raw locators exposed by a configured alert dialog.
 *
 * @typeParam TConfig - The alert dialog configuration.
 * @public
 */
export type TAlertDialogLocators<TConfig extends IAlertDialogConfig> = Readonly<{
    /** The confirming control. */
    confirmButton: Locator;
    /** The cancelling control, when a `cancelButton` is configured. */
    cancelButton?: Locator;
    /** The message element, when a `message` override is configured. */
    message?: Locator;
}> &
    TElementLocators<TConfigElements<TConfig>>;
