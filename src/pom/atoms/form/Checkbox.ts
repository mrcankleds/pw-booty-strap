import { expect } from '@playwright/test';
import { Checkable, settleChecked } from './Checkable.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/**
 * A semantic wrapper for a native or ARIA checkbox.
 *
 * @remarks
 * Works with `input type="checkbox"` and elements with `role="checkbox"` and `aria-checked`.
 * Actions reject with a Playwright `TimeoutError` if the checkbox is not actionable in time.
 *
 * @example
 * ```ts
 * const terms = new Checkbox(page.getByRole('checkbox', { name: 'Accept terms' }));
 * await terms.check();
 * await terms.expectChecked();
 * ```
 *
 * @public
 */
export class Checkbox extends Checkable {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'checkbox';

    /**
     * Unchecks the checkbox, doing nothing if it is already unchecked.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the checkbox is not actionable in time.
     *
     * @example
     * ```ts
     * await terms.uncheck();
     * ```
     */
    public async uncheck(options?: TActionOptions<'uncheck'>): Promise<void> {
        await settleChecked(
            this.locator,
            false,
            async () => {
                await this.locator.uncheck(options);
            },
            options?.timeout,
        );
    }

    /**
     * Sets the checkbox to the given state, doing nothing if it already matches.
     *
     * @param checked - `true` to check the box, `false` to uncheck it.
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the checkbox is not actionable in time.
     */
    public async setChecked(
        checked: boolean,
        options?: TActionOptions<'setChecked'>,
    ): Promise<void> {
        await settleChecked(
            this.locator,
            checked,
            async () => {
                await this.locator.setChecked(checked, options);
            },
            options?.timeout,
        );
    }

    /**
     * Asserts that the checkbox is mixed (indeterminate), by `aria-checked="mixed"` or the native
     * `indeterminate` property.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the checkbox is still not mixed at the timeout.
     */
    public async expectMixed(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeChecked({ ...options, indeterminate: true });
    }
}
