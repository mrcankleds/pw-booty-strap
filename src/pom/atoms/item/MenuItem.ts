import { expect } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/** The attribute that reports whether a checkable menu item is checked. */
const CHECKED_ATTRIBUTE = 'aria-checked';

/**
 * A semantic wrapper for an element with the `menuitem`, `menuitemcheckbox` or `menuitemradio`
 * role.
 *
 * @remarks
 * {@link MenuItem.isChecked} reads once and does not retry, whereas the `expect*` methods retry
 * until they pass or time out. The checked-state members apply to checkbox and radio items only,
 * because a plain `menuitem` has no `aria-checked` attribute.
 *
 * Actions reject with a Playwright `TimeoutError` if the item is not actionable in time.
 * Assertions reject with an assertion error if the expectation still does not hold in time.
 *
 * @example
 * ```ts
 * const wrap = new MenuItem(page.getByRole('menuitemcheckbox', { name: 'Word wrap' }));
 * await wrap.select();
 * await wrap.expectChecked();
 * ```
 *
 * @public
 */
export class MenuItem extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'menuitem';

    /**
     * Clicks the menu item, waiting until it is actionable.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the item is not actionable in time.
     */
    public async select(options?: TActionOptions<'click'>): Promise<void> {
        await this.click(options);
    }

    /**
     * Reports whether a checkbox or radio menu item is currently checked.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer {@link MenuItem.expectChecked}.
     * It applies to checkbox and radio items only.
     *
     * @returns `true` if `aria-checked` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the item does not exist in time.
     */
    public async isChecked(): Promise<boolean> {
        return (await this.locator.getAttribute(CHECKED_ATTRIBUTE)) === 'true';
    }

    /**
     * Asserts that a checkbox or radio menu item is checked, retrying until it is or the timeout
     * passes.
     *
     * @remarks
     * This applies to checkbox and radio items only.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-checked` is still not `"true"` at the timeout.
     */
    public async expectChecked(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(CHECKED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that a checkbox or radio menu item is unchecked, retrying until it is or the timeout
     * passes.
     *
     * @remarks
     * This applies to checkbox and radio items only.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-checked` is still not `"false"` at the timeout.
     */
    public async expectUnchecked(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(CHECKED_ATTRIBUTE, 'false', options);
    }
}
