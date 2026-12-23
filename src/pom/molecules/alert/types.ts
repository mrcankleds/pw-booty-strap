import type { Locator } from '@playwright/test';
import type { TButtonDefinition, TElementLocators, TPartDefinition } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements, TPartLocators } from '../../base/index.ts';

/**
 * Configuration used to construct an {@link Alert} or {@link Toast}.
 *
 * @remarks
 * Every part is optional because applications differ.
 *
 * @public
 */
export interface IAlertConfig extends IElementsConfig {
    /**
     * The accessible name, raw locator, or root-scoped resolver for the dismiss button.
     * A string is the exact accessible name of a `button` inside the alert, and a regular
     * expression matches part of it. Optional, with no
     * default: when omitted, `dismiss()` throws and `locators.dismissButton` is absent.
     */
    readonly dismissButton?: TButtonDefinition;
    /**
     * The title element, as a raw locator or root-scoped resolver.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional, with no default: when
     * omitted, `expectTitle` checks the whole alert.
     */
    readonly title?: TPartDefinition;
    /**
     * The message element, as a raw locator or root-scoped resolver.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional, with no default: when
     * omitted, `message()` and `expectMessage` use the whole alert.
     */
    readonly message?: TPartDefinition;
    /**
     * The attribute on the alert root that carries its severity, such as `'data-kind'`.
     *
     * @remarks
     * Severity is application-specific, so it is only checked by {@link Alert.expectSeverity}
     * when this is set.
     * Accepts an attribute name. Optional, with no default: when omitted, `expectSeverity` throws.
     */
    readonly severityAttribute?: string;
}

/**
 * Raw locators exposed by a configured alert.
 *
 * @typeParam TConfig - The alert configuration.
 * @public
 */
export type TAlertLocators<TConfig extends IAlertConfig> = Readonly<{
    /** The dismiss button, when one was configured. */
    dismissButton?: Locator;
}> &
    TPartLocators<'title' | 'message'> &
    TElementLocators<TConfigElements<TConfig>>;
