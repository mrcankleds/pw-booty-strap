import type { Locator } from '@playwright/test';
import type { TButtonDefinition, TElementLocators } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements } from '../../base/index.ts';

/**
 * Configuration used to construct a popover's standard controls.
 *
 * @public
 */
export interface IPopoverConfig extends IElementsConfig {
    /**
     * The button that opens the popover. A string is the exact accessible name of a `button`
     * anywhere on the page, and a regular expression matches part of it.
     * A raw locator or a `(root) => Locator` resolver is also accepted. Required: there is no
     * default.
     */
    readonly trigger: TButtonDefinition;
    /**
     * The close control inside the popover; when omitted, Escape closes it.
     * A string is the exact accessible name of a `button` inside the popover, and a regular
     * expression matches part of it. A raw locator or a `(root) => Locator` resolver is also
     * accepted. Optional, with no default.
     */
    readonly closeButton?: TButtonDefinition;
}

/**
 * Raw locators exposed by a configured popover.
 *
 * @typeParam TConfig - The popover configuration.
 * @public
 */
export type TPopoverLocators<TConfig extends IPopoverConfig> = Readonly<{
    /** The locator for the trigger button. */
    triggerButton: Locator;
    /** The locator for the close control, when configured. */
    closeButton?: Locator;
}> &
    TElementLocators<TConfigElements<TConfig>>;
