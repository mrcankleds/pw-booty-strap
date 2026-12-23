import type { Locator } from '@playwright/test';
import type { TElementLocators, TPartDefinition, TRoleDefinition } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements } from '../../base/index.ts';

/**
 * Configuration used to construct a card.
 *
 * @remarks
 * Every property is optional.
 *
 * @public
 */
export interface ICardConfig extends IElementsConfig {
    /**
     * Overrides the title; defaults to the first heading in the card.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional: when omitted, the default
     * applies.
     */
    readonly title?: TPartDefinition;
    /**
     * The primary link that {@link Card.open} follows. A string is the exact accessible name of a
     * `link` in the card, and a regular expression matches part of it. Defaults to the first link in the card.
     * A raw locator or `(root) => Locator` is also accepted. Optional: when omitted, the default
     * applies, and `open()` throws if the card has no link.
     */
    readonly link?: TRoleDefinition;
}

/**
 * Raw locators exposed by a configured card.
 *
 * @typeParam TConfig - The card configuration.
 * @public
 */
export type TCardLocators<TConfig extends ICardConfig> = Readonly<{
    /** The card title: the configured one, or the first heading. */
    title: Locator;
    /** The primary link: the configured one, or the first link. */
    link: Locator;
}> &
    TElementLocators<TConfigElements<TConfig>>;
