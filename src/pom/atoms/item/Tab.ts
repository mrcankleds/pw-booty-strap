import { Selectable } from '../Selectable.ts';
import type { TAriaRole } from '../types.ts';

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
export class Tab extends Selectable {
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
}
