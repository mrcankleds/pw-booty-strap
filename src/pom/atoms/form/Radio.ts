import { Checkable } from './Checkable.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions } from '../../locator-options.ts';

/**
 * A semantic wrapper for a native or ARIA radio button.
 *
 * @remarks
 * Works with `input type="radio"` and elements with `role="radio"` and `aria-checked`. A radio
 * cannot be unchecked directly, so only {@link Radio.select} is offered.
 *
 * @example
 * ```ts
 * const express = new Radio(page.getByRole('radio', { name: 'Express' }));
 * await express.select();
 * await express.expectChecked();
 * ```
 *
 * @public
 */
export class Radio extends Checkable {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'radio';

    /**
     * Selects the radio, doing nothing if it is already selected.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the radio is not actionable in time.
     */
    public async select(options?: TActionOptions<'check'>): Promise<void> {
        await this.check(options);
    }
}
