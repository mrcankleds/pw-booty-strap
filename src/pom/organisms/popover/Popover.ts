import type { Locator } from '@playwright/test';
import { createButton, DisclosureButton } from '../../atoms/button/index.ts';
import type { Button } from '../../atoms/button/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { OpenableComponent } from '../../base/index.ts';
import type { TAssertionOptions, TConfigElements, TInferableConfig } from '../../base/index.ts';
import {
    assertUniqueLocatorNames,
    createExtraElements,
    definedOnly,
    partSources,
    resolvePageWideButton,
} from '../../base/index.ts';
import type { IPopoverConfig, TPopoverLocators } from './types.ts';

/** Controls a popover exposes in `locators`; `trigger` is exposed as `triggerButton`. */
const POPOVER_CONTROLS = ['trigger', 'closeButton'] as const;

/**
 * A non-modal panel that a trigger button opens and closes.
 *
 * @remarks
 * `root` is the popover panel, which counts as open while it is visible. The trigger is normally
 * outside the panel, so a string `trigger` is looked up page-wide as a button with that exact
 * accessible name. Without a `closeButton`, {@link Popover.close} presses Escape.
 *
 * @example
 * ```ts
 * const popover = new Popover(page.getByRole('region', { name: 'Filters' }), {
 *     trigger: 'Filters',
 *     closeButton: 'Close',
 *     elements: { apply: button('Apply') },
 * });
 * await popover.open();
 * await popover.expectTriggerExpanded();
 * await popover.elements.apply.click();
 * await popover.close();
 * ```
 *
 * @typeParam TConfig - The popover configuration, inferred from the constructor argument.
 * @public
 */
export class Popover<TConfig extends IPopoverConfig> extends OpenableComponent<
    TPopoverLocators<TConfig>
> {
    /** The trigger button that opens the popover. */
    public readonly trigger: DisclosureButton;
    /** The close control inside the popover, when configured. */
    private readonly closeControl: Button | undefined;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a popover from its panel and a control configuration.
     *
     * @param root - The locator for the popover panel.
     * @param config - The required trigger, optional close button and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IPopoverConfig>);
    public constructor(root: Locator, config: TInferableConfig<IPopoverConfig, IPopoverConfig>) {
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Popover', [
            ...partSources(config, POPOVER_CONTROLS, { trigger: 'triggerButton' }),
            ...extra.sources,
        ]);

        const trigger = new DisclosureButton(resolvePageWideButton(root, config.trigger));
        const closeControl =
            config.closeButton === undefined ? undefined : createButton(root, config.closeButton);
        const locators: TPopoverLocators<TConfig> = {
            triggerButton: trigger.locator,
            ...definedOnly({ closeButton: closeControl?.locator }),
            ...extra.locators,
        };

        super(root, locators);
        this.trigger = trigger;
        this.closeControl = closeControl;
        this.elements = extra.elements;
    }

    /**
     * Opens the popover by clicking the trigger, then waits for the panel to be visible.
     *
     * @remarks
     * Does not click when the popover is already open.
     *
     * @throws If the panel is not visible in time.
     */
    public async open(): Promise<void> {
        await this.openWith(this.trigger);
    }

    /**
     * Closes the popover with its close button, or with Escape when none is configured, then
     * waits for the panel to be hidden.
     *
     * @remarks
     * Does nothing when the popover is already closed.
     *
     * @throws If the panel is still visible at the timeout.
     */
    public async close(): Promise<void> {
        if (await this.isOpen()) {
            await this.closeWith(this.closeControl);
        }
    }

    /**
     * Opens the popover when it is closed and closes it when it is open.
     *
     * @throws If the panel does not reach the new state in time.
     */
    public async toggle(): Promise<void> {
        if (await this.isOpen()) {
            await this.close();
        } else {
            await this.open();
        }
    }

    /**
     * Asserts that the trigger reports `aria-expanded="true"`.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the trigger is not expanded at the timeout.
     */
    public async expectTriggerExpanded(options?: TAssertionOptions): Promise<void> {
        await this.trigger.expectExpanded(options);
    }

    /**
     * Asserts that the trigger reports `aria-expanded="false"`.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the trigger is not collapsed at the timeout.
     */
    public async expectTriggerCollapsed(options?: TAssertionOptions): Promise<void> {
        await this.trigger.expectCollapsed(options);
    }
}
