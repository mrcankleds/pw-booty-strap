import { expect, type Locator } from '@playwright/test';
import { Button, createButton } from '../../atoms/button/index.ts';
import { Element } from '../../atoms/Element.ts';
import type { TElementInstances, TRoleDefinition, TRoleElements } from '../../atoms/types.ts';
import { createRoleMap, resolveDefinition } from '../../atoms/util.ts';
import { BaseComponent, itemNamed } from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import {
    assertUniqueLocatorNames,
    createExtraElements,
    namedSources,
    namesWhere,
    positionWhere,
} from '../../base/index.ts';
import { hiddenAwareSlides, tabFor } from './slides.ts';
import { waitForTransitions } from './transitions.ts';
import type { ICarouselConfig, TCarouselLocators } from './types.ts';

/** The default slide selector, following the WAI-ARIA carousel pattern. */
const SLIDE_SELECTOR = '[aria-roledescription="slide"]';

/** The default accessible name of the rotation button. */
const DEFAULT_ROTATION_NAME = /slide ?show|rotation/i;

/** The default label of a rotation button that is currently rotating. */
const DEFAULT_ROTATING_LABEL = /\b(stop|pause)\b/i;

/**
 * A slide carousel, following the WAI-ARIA carousel pattern.
 *
 * @remarks
 * `root` is the element with `aria-roledescription="carousel"`. Slides are
 * `aria-roledescription="slide"` groups. The current slide is the visible one or, with
 * `activeSlide`, the one that locator matches, for tracks on which every slide stays visible.
 * Cloned slides cannot be told apart from real ones, so leave them out with `slideItems`. A named
 * slide is matched by its accessible name even while hidden. An optional rotation button reports its
 * state through its label (`rotatingLabel`), and an optional picker is a `tablist` with one tab
 * per slide, in slide order.
 *
 * @example
 * ```ts
 * const carousel = new Carousel(page.getByRole('region', { name: 'Featured' }), {
 *     slides: { intro: '1 of 3', pricing: '2 of 3' },
 * });
 * await carousel.next();
 * await carousel.expectCurrent('pricing');
 * await carousel.goTo('intro');
 * await carousel.pause();
 * ```
 *
 * @typeParam TConfig - The carousel configuration, inferred from the constructor argument.
 * @public
 */
export class Carousel<
    TConfig extends ICarouselConfig = TUnnamedConfig<ICarouselConfig>,
> extends BaseComponent<TCarouselLocators<TConfig>> {
    /** The previous-slide button. */
    public readonly previousButton: Button;
    /** The next-slide button. */
    public readonly nextButton: Button;
    /** The rotation button; it may not exist. */
    public readonly rotationButton: Button;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** Every slide, in document order. */
    private readonly allSlides: Locator;
    /** What the current slide matches, when visibility does not say which slide is current. */
    private readonly active: Locator | undefined;
    /** The slide picker tab list. */
    private readonly picker: Locator;
    /** The configured named slides. */
    private readonly slideElements: TRoleElements<TConfigItems<TConfig, 'slides'>, Element>;
    /** What the rotation button is labelled while rotating. */
    private readonly rotatingLabel: string | RegExp;

    /**
     * Creates a carousel from its container alone, with the default controls and no named slides.
     *
     * @param root - The locator for the carousel's outermost element.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a carousel from its container and a configuration.
     *
     * @param root - The locator for the carousel's outermost element.
     * @param config - The named slides, control overrides and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ICarouselConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<ICarouselConfig, ICarouselConfig> = {},
    ) {
        const allSlides = resolveDefinition(root, config.slideItems, root.locator(SLIDE_SELECTOR));
        const active = resolveDefinition(root, config.activeSlide);
        const previous = createControl(root, config.previous, /previous/i);
        const next = createControl(root, config.next, /next/i);
        const rotation = createControl(root, config.rotation, DEFAULT_ROTATION_NAME);
        const picker = resolveDefinition(root, config.picker, root.getByRole('tablist'));
        const slideMap = createRoleMap<TConfigItems<TConfig, 'slides'>, Element, 'Slide'>(
            root,
            // `Object.fromEntries` loses the key type; the keys are exactly the configured names.
            hiddenAwareSlides(
                config.slides,
                config.slideItems === undefined ? undefined : allSlides,
            ) as TConfigItems<TConfig, 'slides'>,
            { role: 'group', suffix: 'Slide', create: (locator) => new Element(locator) },
        );
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Carousel', [
            ['slides', 'slides'],
            ['previousButton', 'previous'],
            ['nextButton', 'next'],
            ['rotationButton', 'rotation'],
            ['picker', 'picker'],
            ...namedSources('slides', config.slides, 'Slide'),
            ...extra.sources,
        ]);

        super(root, {
            slides: allSlides,
            previousButton: previous.locator,
            nextButton: next.locator,
            rotationButton: rotation.locator,
            picker,
            ...slideMap.locators,
            ...extra.locators,
        });
        this.previousButton = previous;
        this.nextButton = next;
        this.rotationButton = rotation;
        this.elements = extra.elements;
        this.allSlides = allSlides;
        // The marker may be on the slide or on an element around it.
        this.active = active?.or(active.locator('*'));
        this.picker = picker;
        this.slideElements = slideMap.elements;
        this.rotatingLabel = config.rotatingLabel ?? DEFAULT_ROTATING_LABEL;
    }

    /**
     * Returns a configured slide, whether or not it is the visible one.
     *
     * @param name - The configured slide name.
     * @returns The slide element.
     */
    public slide(name: TConfigItemName<TConfig, 'slides'>): Element {
        return itemNamed('Carousel', this.slideElements, name);
    }

    /**
     * Reads the position of the current slide among all slides. Reads once and does not retry.
     *
     * @remarks
     * The position is the one in the document, so it differs from the slide's number in a loop
     * that reorders its slides; use {@link Carousel.currentSlide} for those.
     *
     * @returns The 0-based index, or `undefined` when no slide is current.
     */
    public async currentIndex(): Promise<number | undefined> {
        return await positionWhere(this.allSlides, async (slide) => await this.isCurrent(slide));
    }

    /**
     * Reads which configured slide is current. Reads once and does not retry.
     *
     * @returns The configured name of the first current named slide, or `undefined` when none is.
     */
    public async currentSlide(): Promise<TConfigItemName<TConfig, 'slides'> | undefined> {
        const names = this.slideNames();
        const current = await namesWhere(
            names,
            async (name) => await this.isCurrent(this.slideElements[name].locator),
        );
        return current[0];
    }

    /**
     * Clicks the next-slide button and waits for the current slide to change, which includes
     * there being no current slide, as when a transition hides every slide or a clone is showing.
     *
     * @remarks
     * With `activeSlide`, CSS transitions already running in the carousel are waited out first
     * (for up to two seconds), because sliding carousels mark the new slide as they start to move
     * and ignore clicks until they stop.
     *
     * @throws An assertion error if the current slide has not changed at the timeout.
     */
    public async next(): Promise<void> {
        await this.step(this.nextButton);
    }

    /**
     * Clicks the previous-slide button and waits for the current slide to change, in the same
     * way as {@link Carousel.next}.
     *
     * @throws An assertion error if the current slide has not changed at the timeout.
     */
    public async previous(): Promise<void> {
        await this.step(this.previousButton);
    }

    /**
     * Shows a named slide.
     *
     * @remarks
     * With a picker (a `tablist`) the slide's tab is clicked: the tab whose `aria-controls` is the
     * slide's `id`, otherwise the tab at the slide's position among all slides (which assumes one
     * slide per tab, so leave clones out with `slideItems`). Otherwise the next-slide button is
     * clicked until the slide is current, at most once per slide, and waiting between clicks
     * until some slide is current, so that a transition is not clicked through. Does nothing if
     * the slide is already current.
     *
     * @param name - The configured slide name.
     * @throws If the slide is not one of the carousel's slides (before anything is clicked), if
     * the carousel comes to rest with no current slide, or if the slide is not current at the end.
     */
    public async goTo(name: TConfigItemName<TConfig, 'slides'>): Promise<void> {
        const target = itemNamed('Carousel', this.slideElements, name).locator;
        if (await this.isCurrent(target)) {
            return;
        }
        await this.settleTransitions();
        const position = await this.indexOf(target);
        const tab =
            (await this.picker.count()) > 0
                ? await tabFor(this.picker, target, position)
                : undefined;
        if (tab === undefined) {
            // No picker: step forwards until the slide shows. Counting positions would be wrong
            // when clones sit among the slides, so a bounded number of steps is tried instead.
            for (let steps = await this.allSlides.count(); steps > 0; steps -= 1) {
                if (await this.isCurrent(target)) {
                    break;
                }
                await this.next();
                await this.expectSettled();
            }
        } else {
            await tab.click();
        }
        await this.expectShowing(
            target,
            `Carousel could not reach slide "${name}"; check that its picker tab or next button works.`,
        );
    }

    /**
     * Asserts that a named slide is the only current slide, retrying until it is.
     *
     * @remarks
     * With `activeSlide` the slide must be the only one that locator matches, and be visible.
     * That proves which slide the carousel marks as current, not where it is on the screen.
     *
     * @param name - The configured slide name.
     * @param options - How long to retry each check.
     * @throws An assertion error if the slide is not the only current one at the timeout.
     */
    public async expectCurrent(
        name: TConfigItemName<TConfig, 'slides'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.expectShowing(
            itemNamed('Carousel', this.slideElements, name).locator,
            undefined,
            options,
        );
        await expect(
            this.active === undefined
                ? this.allSlides.filter({ visible: true })
                : this.allSlides.and(this.active),
        ).toHaveCount(1, options);
    }

    /**
     * Asserts the total number of slides, visible or not, retrying until it matches.
     *
     * @param count - The expected number of slides.
     * @param options - How long to retry each check.
     * @throws An assertion error if the carousel is not on the page, or the count still differs, at
     * the timeout.
     */
    public async expectSlideCount(count: number, options?: TAssertionOptions): Promise<void> {
        await expect(this.root, 'Carousel is not on the page').toBeAttached(options);
        await expect(this.allSlides).toHaveCount(count, options);
    }

    /**
     * Reports whether the slides are rotating automatically. Reads once and does not retry.
     *
     * @remarks
     * The rotation button offers to stop while rotating, so the state is read from its label
     * (`aria-label`, otherwise its text) against `rotatingLabel`.
     *
     * @returns `true` when the rotation button's label matches `rotatingLabel`.
     * @throws If the carousel has no rotation button.
     */
    public async isRotating(): Promise<boolean> {
        if ((await this.rotationButton.locator.count()) === 0) {
            throw new Error(
                'Carousel has no rotation button. Configure one with the `rotation` option.',
            );
        }
        const label =
            (await this.rotationButton.locator.getAttribute('aria-label')) ??
            (await this.rotationButton.text());
        // `search` always starts at the beginning, while `test` remembers its place in a global pattern.
        return typeof this.rotatingLabel === 'string'
            ? label.includes(this.rotatingLabel)
            : label.search(this.rotatingLabel) !== -1;
    }

    /**
     * Stops automatic rotation if it is running, and waits until it has stopped.
     *
     * @throws If the carousel has no rotation button, or an assertion error if it keeps rotating.
     */
    public async pause(): Promise<void> {
        await this.setRotating(false);
    }

    /**
     * Starts automatic rotation if it is stopped, and waits until it is running.
     *
     * @throws If the carousel has no rotation button, or an assertion error if it stays stopped.
     */
    public async play(): Promise<void> {
        await this.setRotating(true);
    }

    /**
     * Lists the configured slide names.
     *
     * @returns The names, in declaration order.
     */
    private slideNames(): TConfigItemName<TConfig, 'slides'>[] {
        // `Object.keys` loses the key type; the keys are exactly the configured slide names.
        return Object.keys(this.slideElements) as TConfigItemName<TConfig, 'slides'>[];
    }

    /**
     * Clicks a step button and waits until the current slide changes.
     *
     * @param button - The previous or next button.
     */
    private async step(button: Button): Promise<void> {
        await this.settleTransitions();
        const before = await this.currentIndex();
        // A loop may move the slides, so with a marker also compare the marked element itself.
        const marked =
            this.active === undefined || before === undefined
                ? undefined
                : await this.allSlides.nth(before).elementHandle();
        try {
            await button.click();
            await expect
                .poll(
                    async () => {
                        const index = await this.currentIndex();
                        if (index !== before) {
                            return true;
                        }
                        if (marked === undefined || index === undefined) {
                            return false;
                        }
                        const markedAt = await this.allSlides.evaluateAll(
                            (elements, old) => elements.findIndex((element) => element === old),
                            marked,
                        );
                        return markedAt !== index;
                    },
                    { message: 'The current slide did not change.' },
                )
                .toBe(true);
        } finally {
            await marked?.dispose();
        }
    }

    /**
     * Waits out the transitions running in the carousel, when `activeSlide` is configured.
     *
     * @remarks
     * Without it a slide only becomes current by becoming visible, so there is nothing to wait for.
     */
    private async settleTransitions(): Promise<void> {
        if (this.active !== undefined) {
            await waitForTransitions(this.root);
        }
    }

    /**
     * Reports whether a slide is current: matched by `activeSlide`, otherwise visible.
     *
     * @param slide - The slide locator.
     * @returns `true` when it is current.
     */
    private async isCurrent(slide: Locator): Promise<boolean> {
        return this.active === undefined
            ? await slide.isVisible()
            : (await slide.and(this.active).count()) > 0;
    }

    /**
     * Asserts that a slide is visible and, with `activeSlide`, marked as current.
     *
     * @param slide - The slide locator.
     * @param message - What to say on failure.
     * @param options - How long to retry each check.
     */
    private async expectShowing(
        slide: Locator,
        message?: string,
        options?: TAssertionOptions,
    ): Promise<void> {
        if (this.active !== undefined) {
            await expect(slide.and(this.active), message).toHaveCount(1, options);
        }
        await expect(slide, message).toBeVisible(options);
    }

    /** Waits until a slide is current, which is not so in the middle of some transitions. */
    private async expectSettled(): Promise<void> {
        await expect
            .poll(async () => (await this.currentIndex()) !== undefined, {
                message:
                    'No slide became current. A carousel that comes to rest on a slide outside `slideItems` cannot be stepped with goTo; use a picker.',
            })
            .toBe(true);
    }

    /**
     * Finds the position of a slide, or of the slide item around it, among all slides.
     *
     * @param slide - The slide locator.
     * @returns The 0-based position.
     * @throws If the slide is not one of the carousel's slides.
     */
    private async indexOf(slide: Locator): Promise<number> {
        await slide.waitFor({ state: 'attached' });
        const around = slide.locator('xpath=ancestor-or-self::*');
        const position = await positionWhere(
            this.allSlides,
            async (item) => (await item.and(around).count()) > 0,
        );
        if (position === undefined) {
            throw new Error('Carousel slide is not one of the carousel slides.');
        }
        return position;
    }

    /**
     * Clicks the rotation button when the state differs, then waits for the new state.
     *
     * @param rotating - The wanted state.
     */
    private async setRotating(rotating: boolean): Promise<void> {
        // A button that never appears is left for `isRotating` to report.
        await expect(this.rotationButton.locator.first())
            .toBeAttached()
            .catch(() => undefined);
        if ((await this.isRotating()) !== rotating) {
            await this.rotationButton.click();
        }
        await expect.poll(async () => await this.isRotating()).toBe(rotating);
    }
}

/**
 * Resolves a control: a configured definition, otherwise a button with the default name.
 *
 * @param root - The carousel root.
 * @param definition - The configured definition, if any.
 * @param defaultName - The accessible name pattern used when nothing is configured.
 * @returns The button.
 */
function createControl(
    root: Locator,
    definition: TRoleDefinition | undefined,
    defaultName: RegExp,
): Button {
    return definition === undefined
        ? new Button(root.getByRole('button', { name: defaultName }))
        : createButton(root, definition);
}
