import { expect, type Locator } from '@playwright/test';
import { createButton, DisclosureButton } from '../../atoms/button/index.ts';
import type { Button } from '../../atoms/button/index.ts';
import { Element } from '../../atoms/Element.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { OpenableComponent } from '../../base/index.ts';
import type {
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';

import {
    assertUniqueLocatorNames,
    createExtraElements,
    createPartMap,
    definedOnly,
    partSources,
    resolvePageWideButton,
} from '../../base/index.ts';
import type { IDrawerConfig, TDrawerLocators, TDrawerSide } from './types.ts';

/** Optional controls a drawer exposes in `locators`; `trigger` is exposed as `triggerButton`. */
const DRAWER_CONTROLS = ['trigger', 'closeButton', 'overlay'] as const;

/** Optional structural locators a drawer exposes under the same name as their configuration key. */
const DRAWER_PARTS = ['header', 'body', 'footer'] as const;

/** How close, in CSS pixels, a panel edge must be to the viewport edge to count as attached. */
const EDGE_TOLERANCE_PX = 1;

/**
 * A side sheet that opens from a trigger, with the open, close and focus checks tests repeat.
 *
 * @remarks
 * `root` is the drawer panel: for a temporary (modal) drawer usually
 * `page.getByRole('dialog', { name })`, and for a persistent or permanent one often
 * `getByRole('navigation')` or `getByRole('complementary')`. The trigger and overlay normally sit
 * outside the panel, so a string `trigger` is resolved page-wide as an exact-name button and wrapped
 * as a {@link DisclosureButton}. The close button is resolved inside the panel.
 *
 * It does not extend `Dialog`, because a drawer's close button is
 * optional: without one, {@link Drawer.close} presses Escape.
 *
 * A drawer counts as open while its panel is visible and at least partly in the viewport, so one
 * that slides off screen (with `translateX(-100%)`, say) is closed. A panel scrolled out of view
 * counts as closed too.
 *
 * How the close methods treat a closed drawer depends on the trigger. With one, they do nothing.
 * Without one, they first wait for the drawer to open and fail with `Drawer is not open`.
 *
 * @typeParam TConfig - The drawer configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const drawer = new Drawer(page.getByRole('dialog', { name: 'Menu' }), {
 *     trigger: 'Open menu',
 *     closeButton: 'Close',
 *     overlay: page.getByTestId('backdrop'),
 *     side: 'left',
 * });
 * await drawer.open();
 * await drawer.expectFocusInside();
 * await drawer.expectSide();
 * await drawer.closeWithEscape();
 * await drawer.expectFocusReturned();
 * ```
 *
 * Every option is optional, so a drawer also works from its panel alone:
 *
 * ```ts
 * await new Drawer(page.getByRole('dialog', { name: 'Menu' })).close();
 * ```
 *
 * @public
 */
export class Drawer<
    TConfig extends IDrawerConfig = TUnnamedConfig<IDrawerConfig>,
> extends OpenableComponent<TDrawerLocators<TConfig>> {
    /** The trigger that opens the drawer, when configured. */
    public readonly trigger: DisclosureButton | undefined;
    /** The close control inside the drawer, when configured. */
    private readonly closeControl: Button | undefined;
    /** The backdrop, when configured. */
    private readonly backdrop: Element | undefined;
    /** The configured default side, if any. */
    private readonly side: TDrawerSide | undefined;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a drawer from its panel alone, with no trigger, close button, overlay or parts.
     *
     * @param root - The locator for the drawer panel.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a drawer from its panel and a control configuration.
     *
     * @param root - The locator for the drawer panel.
     * @param config - The optional trigger, close button, overlay, side and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IDrawerConfig>);
    public constructor(root: Locator, config: TInferableConfig<IDrawerConfig, IDrawerConfig> = {}) {
        const extra = createExtraElements<TConfig>(root, config);
        const parts = createPartMap(root, config, DRAWER_PARTS);
        assertUniqueLocatorNames('Drawer', [
            ...partSources(config, DRAWER_CONTROLS, { trigger: 'triggerButton' }),
            ...extra.sources,
            ...parts.sources,
        ]);

        const trigger =
            config.trigger === undefined
                ? undefined
                : new DisclosureButton(resolvePageWideButton(root, config.trigger));
        const closeControl =
            config.closeButton === undefined ? undefined : createButton(root, config.closeButton);
        const backdrop =
            config.overlay === undefined
                ? undefined
                : new Element(resolvePageWideButton(root, config.overlay));
        const locators: TDrawerLocators<TConfig> = {
            ...definedOnly({
                triggerButton: trigger?.locator,
                closeButton: closeControl?.locator,
                overlay: backdrop?.locator,
            }),
            ...extra.locators,
            ...parts.locators,
        };

        super(root, locators);
        this.trigger = trigger;
        this.closeControl = closeControl;
        this.backdrop = backdrop;
        this.side = config.side;
        this.elements = extra.elements;
    }

    /**
     * Reports whether the panel is visible and in the viewport right now, without retrying.
     *
     * @returns `true` when some part of the panel is on screen.
     */
    public override async isOpen(): Promise<boolean> {
        if (!(await super.isOpen())) {
            return false;
        }
        // Asking the locator would wait for a panel that was removed a moment ago.
        const [panel] = await this.root.elementHandles();
        const box = (await panel?.boundingBox()) ?? null;
        const viewport = this.root.page().viewportSize();
        if (box === null || viewport === null) {
            return box !== null;
        }
        return (
            box.x < viewport.width &&
            box.y < viewport.height &&
            box.x + box.width > 0 &&
            box.y + box.height > 0
        );
    }

    /**
     * Asserts that the panel is visible and in the viewport, retrying.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if the panel is hidden or off screen at the timeout.
     */
    public override async expectOpen(options?: TAssertionOptions): Promise<void> {
        await super.expectOpen(options);
        await expect(this.root).toBeInViewport(options);
    }

    /**
     * Asserts that the panel is hidden, detached or out of the viewport, retrying.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the panel is still on screen at the timeout.
     */
    public override async expectClosed(options?: TAssertionOptions): Promise<void> {
        await expect
            .poll(async () => await this.isClosed(), {
                ...options,
                message: 'Expected the drawer to be hidden or off screen',
            })
            .toBe(true);
    }

    /**
     * Opens the drawer by clicking the trigger, then waits for the panel to be on screen.
     *
     * @remarks
     * Does nothing if the drawer is already open.
     *
     * @throws If no `trigger` is configured, or if the panel is not visible in time.
     */
    public async open(): Promise<void> {
        await this.openWith(this.requireTrigger('open'));
    }

    /**
     * Closes the drawer with its close button, or with Escape when none is configured, then waits
     * for the panel to be hidden.
     *
     * @remarks
     * With a `trigger`, does nothing when the drawer is already closed. Without one, first waits
     * for the drawer to open.
     *
     * @throws An assertion error starting `Drawer is not open` if a drawer without a `trigger` does
     * not open in time, or if the panel is still visible at the timeout.
     */
    public async close(): Promise<void> {
        if (!(await this.isAlreadyClosed())) {
            await this.closeWith(this.closeControl);
        }
    }

    /**
     * Closes the drawer by pressing Escape, then waits for the panel to be hidden.
     *
     * @remarks
     * With a `trigger`, does nothing when the drawer is already closed. Without one, first waits
     * for the drawer to open. Escape is never pressed while the panel is closed.
     *
     * @throws An assertion error starting `Drawer is not open` if a drawer without a `trigger` does
     * not open in time, or if the panel is still visible at the timeout.
     */
    public async closeWithEscape(): Promise<void> {
        if (await this.isAlreadyClosed()) {
            return;
        }
        await this.pressEscape();
    }

    /**
     * Closes the drawer by clicking the overlay outside the panel, then waits for it to be hidden.
     *
     * @remarks
     * The click lands at the centre of the largest part of the overlay that the panel does not
     * cover, found from the two bounding boxes, so it works for every side and for panels that do
     * not span the viewport. With a `trigger`, does nothing when the drawer is already closed.
     * Without one, first waits for the drawer to open.
     *
     * @throws If no `overlay` is configured, if the overlay or panel is not rendered, or if the
     * overlay is entirely covered by the panel. An assertion error starting `Drawer is not open` if
     * a drawer without a `trigger` does not open in time.
     */
    public async closeByOverlay(): Promise<void> {
        if (this.backdrop === undefined) {
            throw new Error(
                'Drawer has no overlay configured. Pass `overlay` to use closeByOverlay().',
            );
        }
        if (await this.isAlreadyClosed()) {
            return;
        }
        const [overlayBox, panelBox] = await Promise.all([
            this.backdrop.locator.boundingBox(),
            this.root.boundingBox(),
        ]);
        if (overlayBox === null || panelBox === null) {
            throw new Error('Drawer overlay or panel is not rendered; check the `overlay` option.');
        }
        const right = overlayBox.x + overlayBox.width;
        const bottom = overlayBox.y + overlayBox.height;
        const panelRight = panelBox.x + panelBox.width;
        const panelBottom = panelBox.y + panelBox.height;
        const gaps = [
            { size: panelBox.x - overlayBox.x, start: overlayBox.x, end: panelBox.x, axis: 'x' },
            { size: right - panelRight, start: panelRight, end: right, axis: 'x' },
            { size: panelBox.y - overlayBox.y, start: overlayBox.y, end: panelBox.y, axis: 'y' },
            { size: bottom - panelBottom, start: panelBottom, end: bottom, axis: 'y' },
        ] as const;
        const widest = gaps.reduce((best, gap) => (gap.size > best.size ? gap : best));
        if (widest.size <= 0) {
            throw new Error('Drawer overlay is entirely covered by the panel; nothing to click.');
        }
        const middle = (widest.start + widest.end) / 2;
        const position =
            widest.axis === 'x'
                ? { x: middle - overlayBox.x, y: overlayBox.height / 2 }
                : { x: overlayBox.width / 2, y: middle - overlayBox.y };
        await this.backdrop.locator.click({ position });
        await this.expectClosed();
    }

    /**
     * Clicks the trigger and waits for the drawer to change between open and closed, for
     * persistent drawers that the trigger shows and hides.
     *
     * @param options - Playwright's click options. With `trial`, nothing is waited for.
     * @throws If no `trigger` is configured, or an assertion error if the state does not change.
     */
    public async toggle(options?: TActionOptions<'click'>): Promise<void> {
        const trigger = this.requireTrigger('toggle');
        const wasOpen = await this.isOpen();
        await trigger.click(options);
        if (options?.trial !== true) {
            await (wasOpen ? this.expectClosed() : this.expectOpen());
        }
    }

    /**
     * Asserts that the trigger has focus, as expected after the drawer closes, retrying.
     *
     * @param options - How long to retry.
     * @throws If no `trigger` is configured, or an assertion error if it is not focused in time.
     */
    public async expectFocusReturned(options?: TAssertionOptions): Promise<void> {
        await expect(this.requireTrigger('expectFocusReturned').locator).toBeFocused(options);
    }

    /**
     * Asserts that the panel's bounding box touches the given viewport edge (within 1px), retrying.
     *
     * @remarks
     * Uses the page's configured viewport size, so it needs a page with a viewport (the default).
     *
     * @param side - The expected edge; defaults to the configured `side`.
     * @param options - How long to retry.
     * @throws If neither `side` nor a configured default is available, or an assertion error if the
     * panel does not touch that edge at the timeout.
     */
    public async expectSide(
        side: TDrawerSide | undefined = this.side,
        options?: TAssertionOptions,
    ): Promise<void> {
        if (side === undefined) {
            throw new Error(
                'Drawer has no side. Pass `side` to the constructor or to expectSide().',
            );
        }
        await expect
            .poll(async () => await this.touchesEdge(side), {
                ...options,
                message: `Expected the drawer to be attached to the ${side} edge of the viewport`,
            })
            .toBe(true);
    }

    /**
     * Waits for the panel to be on screen before a drawer without a trigger is closed.
     *
     * @param component - The component name used in the message.
     * @param options - How long to wait.
     * @throws An assertion error starting `<component> is not open` if it is still closed.
     */
    protected override async requireOpen(
        component: string,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect
            .poll(async () => await this.isOpen(), {
                ...options,
                message: `${component} is not open`,
            })
            .toBe(true);
    }

    /**
     * Settles the state a close method starts from: a drawer with a trigger may already be closed,
     * whereas one without a trigger is waited for.
     *
     * @returns `true` when there is nothing to close.
     * @throws An assertion error if a drawer without a trigger does not open in time.
     */
    private async isAlreadyClosed(): Promise<boolean> {
        if (this.trigger !== undefined) {
            return await this.isClosed();
        }
        await this.requireOpen('Drawer');
        return false;
    }

    /**
     * Returns the trigger or throws a descriptive error.
     *
     * @param method - The calling method, for the message.
     * @returns The trigger button.
     */
    private requireTrigger(method: string): DisclosureButton {
        if (this.trigger === undefined) {
            throw new Error(
                `Drawer has no trigger configured. Pass \`trigger\` to use ${method}().`,
            );
        }
        return this.trigger;
    }

    /**
     * Reads once whether the panel touches a viewport edge.
     *
     * @param side - The edge to test.
     * @returns `true` when the panel box is within tolerance of that edge.
     */
    private async touchesEdge(side: TDrawerSide): Promise<boolean> {
        const box = await this.root.boundingBox();
        if (box === null) {
            return false;
        }
        const viewport = this.root.page().viewportSize();
        if (viewport === null) {
            throw new Error(
                'Drawer.expectSide() needs a viewport size; the page has none (viewport: null).',
            );
        }
        switch (side) {
            case 'left':
                return box.x <= EDGE_TOLERANCE_PX;
            case 'right':
                return box.x + box.width >= viewport.width - EDGE_TOLERANCE_PX;
            case 'top':
                return box.y <= EDGE_TOLERANCE_PX;
            case 'bottom':
                return box.y + box.height >= viewport.height - EDGE_TOLERANCE_PX;
        }
    }
}
