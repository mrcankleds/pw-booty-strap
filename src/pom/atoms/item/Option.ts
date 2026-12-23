import { expect } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/** The attribute that reports whether an option is selected. */
const SELECTED_ATTRIBUTE = 'aria-selected';

/**
 * A semantic wrapper for an element with the `option` role, such as an item in a listbox.
 *
 * @remarks
 * {@link Option.isSelected} reads once and does not retry, whereas the `expect*` methods retry
 * until they pass or time out. Actions reject with a Playwright `TimeoutError` if the option is
 * not actionable in time.
 *
 * @example
 * ```ts
 * const london = new Option(page.getByRole('option', { name: 'London' }));
 * await london.select();
 * await london.expectSelected();
 * ```
 *
 * @public
 */
export class Option extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'option';

    /**
     * Clicks the option, waiting until it is actionable.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the option is not actionable in time.
     */
    public async select(options?: TActionOptions<'click'>): Promise<void> {
        await this.click(options);
    }

    /**
     * Reports whether the option is currently selected.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer {@link Option.expectSelected}.
     *
     * @returns `true` if `aria-selected` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the option does not exist in time.
     */
    public async isSelected(): Promise<boolean> {
        return (await this.locator.getAttribute(SELECTED_ATTRIBUTE)) === 'true';
    }

    /**
     * Asserts that the option is selected, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still not `"true"` at the timeout.
     */
    public async expectSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the option is not selected, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still `"true"` at the timeout.
     */
    public async expectNotSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }
}
