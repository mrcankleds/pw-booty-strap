import { Selectable } from '../Selectable.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions } from '../../locator-options.ts';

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
export class Option extends Selectable {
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
}
