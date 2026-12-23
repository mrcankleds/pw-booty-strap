import { expect } from '@playwright/test';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';
import { Button } from './Button.ts';

/** The attribute that reports whether a disclosure is open. */
const EXPANDED_ATTRIBUTE = 'aria-expanded';

/**
 * A semantic wrapper for a button that shows or hides content through `aria-expanded`.
 *
 * @remarks
 * Use it for accordion headers, menu triggers and popover triggers. {@link DisclosureButton.isExpanded}
 * reads once and does not retry, whereas the `expect*` methods, and the assertion inside
 * {@link DisclosureButton.expand} and {@link DisclosureButton.collapse}, retry until they pass or
 * time out.
 *
 * Actions reject with a Playwright `TimeoutError` if the button is not actionable in time.
 * Assertions reject with an assertion error if the expectation still does not hold in time.
 *
 * @example
 * ```ts
 * const trigger = new DisclosureButton(page.getByRole('button', { name: 'Details' }));
 * await trigger.expand();
 * await trigger.expectExpanded();
 * await trigger.collapse();
 * ```
 *
 * @public
 */
export class DisclosureButton extends Button {
    /**
     * Reports whether the button is currently expanded.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer
     * {@link DisclosureButton.expectExpanded}.
     *
     * @returns `true` if `aria-expanded` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the button does not exist in time.
     */
    public async isExpanded(): Promise<boolean> {
        return (await this.locator.getAttribute(EXPANDED_ATTRIBUTE)) === 'true';
    }

    /**
     * Expands the button; does nothing if it is already expanded.
     *
     * @remarks
     * The current state is read once to decide whether to click. The new state is then asserted,
     * retrying until it holds or the timeout passes.
     *
     * @throws A Playwright `TimeoutError` if the button is not actionable in time, or an assertion
     * error if it is still collapsed at the timeout.
     */
    public async expand(): Promise<void> {
        if (!(await this.isExpanded())) {
            await this.click();
        }
        await this.expectExpanded();
    }

    /**
     * Collapses the button; does nothing if it is already collapsed.
     *
     * @remarks
     * The current state is read once to decide whether to click. The new state is then asserted,
     * retrying until it holds or the timeout passes.
     *
     * @throws A Playwright `TimeoutError` if the button is not actionable in time, or an assertion
     * error if it is still expanded at the timeout.
     */
    public async collapse(): Promise<void> {
        if (await this.isExpanded()) {
            await this.click();
        }
        await this.expectCollapsed();
    }

    /**
     * Clicks the button, flipping its state.
     *
     * @param options - Playwright's options for the click.
     * @throws A Playwright `TimeoutError` if the button is not actionable in time.
     */
    public async toggle(options?: TActionOptions<'click'>): Promise<void> {
        await this.click(options);
    }

    /**
     * Asserts that the button is expanded, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-expanded` is still not `"true"` at the timeout.
     */
    public async expectExpanded(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(EXPANDED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the button is collapsed, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-expanded` is still not `"false"` at the timeout.
     */
    public async expectCollapsed(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(EXPANDED_ATTRIBUTE, 'false', options);
    }
}
