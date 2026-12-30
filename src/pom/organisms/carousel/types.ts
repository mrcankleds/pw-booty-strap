import type { Locator } from '@playwright/test';
import type {
    TElementLocators,
    TPartDefinition,
    TRoleDefinition,
    TRoleDefinitions,
    TRoleLocators,
} from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements, TConfigItems } from '../../base/index.ts';

/**
 * Configuration used to construct a carousel.
 *
 * @remarks
 * Every property is optional, so `new Carousel(root)` is enough.
 *
 * @public
 */
export interface ICarouselConfig extends IElementsConfig {
    /**
     * Named slides. A string is the exact accessible name of a `group` slide, such as `'1 of 4'`,
     * and a regular expression matches part of it;
     * hidden slides are matched too, and with `slideItems` only slides among, or inside, those
     * items. Unnamed slides still count towards the slide total.
     * A raw locator or `(root) => Locator` is also accepted. Optional, with no default: when
     * omitted, there are no named slides, so `current()` returns `undefined` and only the unnamed
     * methods are usable.
     */
    readonly slides?: TRoleDefinitions;
    /**
     * Overrides every slide, in order; defaults to `[aria-roledescription="slide"]` in the root.
     * If the carousel loops with cloned slides, exclude the clones here: they then no longer
     * affect counts, positions, picker tabs or named slides.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly slideItems?: TPartDefinition;
    /**
     * Matches the current slide, or an element around it, for carousels whose other slides stay
     * visible, such as a track that moves sideways: `(root) => root.locator('[data-active]')`.
     * Defaults to treating the visible slide as the current one.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly activeSlide?: TPartDefinition;
    /**
     * Overrides the previous-slide button; defaults to `ui.words.previous`, or a button
     * named `/previous/i`.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. Optional: when omitted, the default applies.
     */
    readonly previous?: TRoleDefinition;
    /**
     * Overrides the next-slide button; defaults to `ui.words.next`, or a button
     * named `/next/i`.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. Optional: when omitted, the default applies.
     */
    readonly next?: TRoleDefinition;
    /**
     * Overrides the rotation (start or stop automatic slide show) button; defaults to
     * `ui.words.rotation`, or a button named `/slide ?show|rotation/i`.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. Optional: when omitted, the default applies, and
     * `isRotating`, `pause` and `play` throw if nothing matches it.
     */
    readonly rotation?: TRoleDefinition;
    /**
     * Overrides the slide picker tab list; defaults to `root.getByRole('tablist')`.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional: when omitted, the default
     * applies, and `goTo` steps with the next button if the carousel has no tab list.
     */
    readonly picker?: TPartDefinition;
    /**
     * The accessible name or text the rotation button has while the slides are rotating (it then
     * offers to stop them). Defaults to `ui.words.rotatingLabel`, or `/\b(stop|pause)\b/i`.
     * A string matches any label that contains it; a regular expression is tested against the
     * label. Optional.
     */
    readonly rotatingLabel?: string | RegExp;
}

/**
 * Raw locators exposed by a configured carousel: the parts below, each slide as `<name>Slide`, each
 * button as `<name>Button` and each extra element by name.
 *
 * @typeParam TConfig - The carousel configuration.
 * @public
 */
export type TCarouselLocators<TConfig extends ICarouselConfig> = Readonly<{
    /** Every slide, visible or not, in document order. */
    slides: Locator;
    /** The previous-slide button. */
    previousButton: Locator;
    /** The next-slide button. */
    nextButton: Locator;
    /** The rotation control button; it may not exist. */
    rotationButton: Locator;
    /** The slide picker tab list; it may not exist. */
    picker: Locator;
}> &
    TRoleLocators<TConfigItems<TConfig, 'slides'>, 'Slide'> &
    TElementLocators<TConfigElements<TConfig>>;
