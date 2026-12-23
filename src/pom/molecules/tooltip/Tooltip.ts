import type { Locator, Page } from '@playwright/test';
import { Element } from '../../atoms/Element.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { INNER_CONTROL_GRACE_MS } from '../../atoms/util.ts';
import {
    assertUniqueLocatorNames,
    byId,
    expectExactText,
    expectPartialText,
    createExtraElements,
    OpenableComponent,
    resolvePageWideButton,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
} from '../../base/index.ts';
import type { ITooltipConfig, TTooltipLocators } from './types.ts';

/**
 * A `role="tooltip"` bubble that appears when its trigger is hovered or focused.
 *
 * @remarks
 * The tooltip counts as open while it is visible. Use the constructor when you already have the
 * tooltip locator; use {@link Tooltip.forTrigger} to find it from the trigger's
 * `aria-describedby`, falling back to the page's only `role="tooltip"` element.
 *
 * @example
 * ```ts
 * const tooltip = await Tooltip.forTrigger(page, { trigger: 'Save' });
 * await tooltip.show();
 * await tooltip.expectText('Saves your changes');
 * await tooltip.hide();
 * ```
 *
 * @typeParam TConfig - The tooltip configuration, inferred from the constructor argument.
 * @public
 */
export class Tooltip<
    TConfig extends ITooltipConfig = TUnnamedConfig<ITooltipConfig>,
> extends OpenableComponent<TTooltipLocators<TConfig>> {
    /** The element that shows the tooltip. */
    public readonly trigger: Element;
    /** Additional named content or controls scoped to the tooltip, from the `elements` map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a tooltip from its own locator and a trigger.
     *
     * @param root - The locator for the `role="tooltip"` element.
     * @param config - The required trigger, and optional named `elements`.
     * @throws If an element name clashes with `trigger`.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ITooltipConfig>);
    public constructor(root: Locator, config: TInferableConfig<ITooltipConfig, ITooltipConfig>) {
        const trigger = new Element(resolvePageWideButton(root, config.trigger));
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Tooltip', [['trigger', 'trigger'], ...extra.sources]);

        super(root, { trigger: trigger.locator, ...extra.locators });
        this.trigger = trigger;
        this.elements = extra.elements;
    }

    /**
     * Creates a tooltip by finding it from its trigger.
     *
     * @remarks
     * When the trigger has an `aria-describedby` at the time of the call, the tooltip is the
     * element with that id; otherwise it is the page-wide `role="tooltip"` element. Call it after
     * the page has rendered the trigger. If the attribute is only added on hover, pass the
     * tooltip locator to the constructor instead.
     *
     * @param page - The page that holds the trigger and tooltip.
     * @param config - The required trigger, and optional named `elements`.
     * @returns The configured tooltip.
     * @throws If the trigger does not exist in time.
     */
    public static async forTrigger<TConfig extends ITooltipConfig>(
        page: Page,
        config: TInferableConfig<TConfig, ITooltipConfig>,
    ): Promise<Tooltip<TConfig>> {
        const trigger = resolvePageWideButton(page.locator('body'), config.trigger);
        const id = await trigger.getAttribute('aria-describedby');
        const first = id?.trim().split(/\s+/)[0];
        const root =
            first === undefined || first === ''
                ? page.getByRole('tooltip')
                : byId(page.locator('body'), first);
        return new Tooltip<TConfig>(root, config);
    }

    /**
     * Shows the tooltip by hovering the trigger, then waits for it to be visible.
     *
     * @throws If the tooltip is not visible in time.
     */
    public async show(): Promise<void> {
        await this.trigger.hover();
        await this.expectOpen();
    }

    /**
     * Shows the tooltip by focusing the trigger, then waits for it to be visible.
     *
     * @throws If the tooltip is not visible in time.
     */
    public async showByFocus(): Promise<void> {
        await this.trigger.locator.focus();
        await this.expectOpen();
    }

    /**
     * Hides the tooltip by moving the mouse away and removing focus from the trigger, presses
     * Escape only if it is still shown, then waits for it to be hidden.
     *
     * @remarks
     * Escape comes last, because it would also close whatever is around a tooltip that does not
     * handle it, such as a dialog. A tooltip that only Escape hides costs a quarter of a second
     * more. Does nothing when the tooltip is already hidden.
     *
     * @throws If the tooltip is still visible at the timeout.
     */
    public async hide(): Promise<void> {
        if (!(await this.isOpen())) {
            return;
        }
        const page = this.root.page();
        await page.mouse.move(0, 0);
        await this.trigger.locator.blur();
        try {
            await this.expectClosed({ timeout: INNER_CONTROL_GRACE_MS });
        } catch {
            await page.keyboard.press('Escape');
            await this.expectClosed();
        }
    }

    /**
     * Reads the tooltip's text once, without retrying.
     *
     * @returns The tooltip's `innerText`.
     * @throws A Playwright `TimeoutError` if the tooltip does not exist in time.
     */
    public async text(): Promise<string> {
        return await this.root.innerText();
    }

    /**
     * Asserts that the tooltip contains the text, retrying until it does or the timeout passes.
     *
     * @param text - The expected text or pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the text is still missing at the timeout.
     */
    public async expectText(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expectPartialText(this.root, text, options);
    }

    /**
     * Asserts that the tooltip's whole text matches, retrying until it does or the timeout passes.
     *
     * @remarks
     * A regular expression matches part of the text unless it has `^` and `$`.
     *
     * @param text - The whole text or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the text still differs at the timeout.
     */
    public async expectExactText(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectExactText(this.root, text, options);
    }
}
