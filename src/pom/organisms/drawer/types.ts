import type { Locator } from '@playwright/test';
import type { TButtonDefinition, TElementLocators, TPartDefinition } from '../../atoms/types.ts';
import type {
    IContentPartsConfig,
    IElementsConfig,
    TConfigElements,
    TPartLocators,
} from '../../base/index.ts';

/**
 * The viewport edge a drawer is attached to.
 *
 * @public
 */
export type TDrawerSide = 'left' | 'right' | 'top' | 'bottom';

/**
 * Configuration used to construct a drawer's controls.
 *
 * @remarks
 * Every control is optional, because drawers vary: a temporary drawer usually has a trigger, a close
 * button and an overlay, whereas a persistent drawer may only have a trigger. A method that needs a
 * control that was not configured throws a descriptive error.
 *
 * @public
 */
export interface IDrawerConfig extends IElementsConfig, IContentPartsConfig {
    /**
     * The control that opens the drawer, usually outside it. A string is the exact accessible name
     * of a `button` anywhere on the page, and a regular expression matches part of it.
     * A raw locator or a `(root) => Locator` resolver is also accepted. Optional, with no default:
     * when omitted, `open()`, `toggle()` and `expectFocusReturned()` throw and the `trigger`
     * property is `undefined`.
     */
    readonly trigger?: TButtonDefinition;
    /**
     * The close control inside the drawer. A string is the exact accessible name of a `button`
     * within the drawer, and a regular expression matches part of it.
     * A raw locator or a `(root) => Locator` resolver is also accepted. Optional, with no default:
     * when omitted, `close()` presses Escape.
     */
    readonly closeButton?: TButtonDefinition;
    /**
     * The backdrop behind a temporary drawer, as a raw locator or a `(root) => Locator` resolver.
     * Optional, with no default: when omitted, `closeByOverlay()` throws.
     */
    readonly overlay?: TPartDefinition;
    /**
     * The viewport edge the drawer is attached to; the default for `expectSide`.
     * Accepts `'left'`, `'right'`, `'top'` or `'bottom'`. Optional, with no default: when omitted,
     * `expectSide()` needs a side argument.
     */
    readonly side?: TDrawerSide;
}

/**
 * Raw locators exposed by a configured drawer.
 *
 * @typeParam TConfig - The drawer configuration.
 * @public
 */
export type TDrawerLocators<TConfig extends IDrawerConfig> = Readonly<{
    /** The open control, when a `trigger` is configured. */
    triggerButton?: Locator;
    /** The close control, when a `closeButton` is configured. */
    closeButton?: Locator;
    /** The backdrop, when an `overlay` is configured. */
    overlay?: Locator;
}> &
    TPartLocators<keyof IContentPartsConfig> &
    TElementLocators<TConfigElements<TConfig>>;
