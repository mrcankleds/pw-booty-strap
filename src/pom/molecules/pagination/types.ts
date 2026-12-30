import type { Locator } from '@playwright/test';
import type { TElementLocators, TPartDefinition } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements } from '../../base/index.ts';

/**
 * Configuration used to construct a pagination component.
 *
 * @remarks
 * Every option is optional, so `new Pagination(root)` is enough.
 *
 * @public
 */
export interface IPaginationConfig extends IElementsConfig {
    /**
     * Overrides the previous-page control; defaults to `ui.words.previous`, or a link or
     * button named like "previous".
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional: when omitted, the default
     * applies, matched inside the root as a case-insensitive substring.
     */
    readonly previous?: TPartDefinition;
    /**
     * Overrides the next-page control; defaults to `ui.words.next`, or a link or
     * button named like "next".
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional: when omitted, the default
     * applies, matched inside the root as a case-insensitive substring.
     */
    readonly next?: TPartDefinition;
    /**
     * Overrides the first-page control; defaults to `ui.words.first`, or a link or
     * button named like "first".
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional: when omitted, the default
     * applies, matched inside the root as a case-insensitive substring.
     */
    readonly first?: TPartDefinition;
    /**
     * Overrides the last-page control; defaults to `ui.words.last`, or a link or
     * button named like "last".
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional: when omitted, the default
     * applies, matched inside the root as a case-insensitive substring.
     */
    readonly last?: TPartDefinition;
}

/**
 * Raw locators exposed by a configured pagination component: the controls below and each extra
 * element by name.
 *
 * @typeParam TConfig - The pagination configuration.
 * @public
 */
export type TPaginationLocators<TConfig extends IPaginationConfig> = Readonly<{
    /** The previous-page control. */
    previous: Locator;
    /** The next-page control. */
    next: Locator;
    /** The first-page control. */
    first: Locator;
    /** The last-page control. */
    last: Locator;
}> &
    TElementLocators<TConfigElements<TConfig>>;
