import { Checkable, settleChecked } from './Checkable.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions } from '../../locator-options.ts';

/**
 * A semantic wrapper for an element with the `switch` role.
 *
 * @remarks
 * On and off are Playwright's checked and unchecked states. Actions reject with a Playwright `TimeoutError` if the switch is not actionable
 * in time.
 *
 * @example
 * ```ts
 * const wifi = new Switch(page.getByRole('switch', { name: 'Wi-Fi' }));
 * await wifi.check();
 * await wifi.expectChecked();
 * ```
 *
 * @public
 */
export class Switch extends Checkable {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'switch';

    /**
     * Unchecks the switch, doing nothing if it is already unchecked.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the switch is not actionable in time.
     *
     * @example
     * ```ts
     * await wifi.uncheck();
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
     * Clicks the switch once, flipping its state.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the switch is not actionable in time.
     */
    public async toggle(options?: TActionOptions<'click'>): Promise<void> {
        await this.click(options);
    }
}
