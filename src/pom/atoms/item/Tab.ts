import { expect } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';
import type { TAssertionOptions } from '../../locator-options.ts';

/** The attribute that reports whether a tab is selected. */
const SELECTED_ATTRIBUTE = 'aria-selected';

/**
 * A semantic wrapper for an element with the `tab` role.
 *
 * @remarks
 * {@link Tab.isSelected} reads once and does not retry, whereas the `expect*` methods, and the
 * assertion inside {@link Tab.select}, retry until they pass or time out.
 *
 * Actions reject with a Playwright `TimeoutError` if the tab is not actionable in time.
 * Assertions reject with an assertion error if the expectation still does not hold in time.
 *
 * @example
 * ```ts
 * const settings = new Tab(page.getByRole('tab', { name: 'Settings' }));
 * await settings.select();
 * await settings.expectSelected();
 * ```
 *
 * @public
 */
export class Tab extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'tab';

    /**
     * Clicks the tab, then asserts that it is selected.
     *
     * @throws A Playwright `TimeoutError` if the tab is not actionable in time, or an assertion
     * error if it is still not selected at the timeout.
     */
    public async select(): Promise<void> {
        await this.click();
        await this.expectSelected();
    }

    /**
     * Reports whether the tab is currently selected.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer {@link Tab.expectSelected}.
     *
     * @returns `true` if `aria-selected` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the tab does not exist in time.
     */
    public async isSelected(): Promise<boolean> {
        return (await this.locator.getAttribute(SELECTED_ATTRIBUTE)) === 'true';
    }

    /**
     * Asserts that the tab is selected, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still not `"true"` at the timeout.
     */
    public async expectSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the tab is not selected, retrying until it is not or the timeout passes.
     *
     * @remarks
     * A missing `aria-selected` attribute counts as not selected.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still `"true"` at the timeout.
     */
    public async expectNotSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }
}
