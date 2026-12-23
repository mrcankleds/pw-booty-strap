import { errors, expect, type Locator } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/**
 * Runs one of Playwright's actions that set a checked state, and allows for a state that changes a
 * moment after the click.
 *
 * @param locator - The checkbox, radio or switch.
 * @param checked - The state that the action sets.
 * @param action - The action.
 * @param timeout - How long to wait for the state. Defaults to that of `expect`.
 * @throws The action's own error, if the control does not reach the state either.
 */
export async function settleChecked(
    locator: Locator,
    checked: boolean,
    action: () => Promise<void>,
    timeout?: number,
): Promise<void> {
    try {
        await action();
    } catch (error: unknown) {
        // Out of time already, so there was no click to wait for.
        if (error instanceof errors.TimeoutError) {
            throw error;
        }
        try {
            await expect(locator).toBeChecked({
                checked,
                ...(timeout !== undefined && { timeout }),
            });
        } catch {
            throw error;
        }
    }
}

/**
 * A shared base for native and ARIA checkboxes, radios and switches.
 *
 * @remarks
 * Playwright's checked-state handling covers native `input` elements and elements with the
 * `checkbox`, `radio` or `switch` role and `aria-checked`. {@link Checkable.isChecked} reads once
 * and does not retry, whereas the `expect*` methods retry until they pass or time out.
 *
 * @example
 * ```ts
 * import { Checkable } from 'pw-booty-strap/pom';
 *
 * const terms = new Checkable(page.getByRole('checkbox', { name: 'Accept terms' }));
 * await terms.check();
 * await terms.expectChecked();
 * ```
 *
 * @public
 */
export class Checkable extends Element {
    /**
     * Checks the control, doing nothing if it is already checked.
     *
     * @remarks
     * Unchecking is offered only by controls that support it, such as `Checkbox` and `Switch`,
     * because Playwright cannot uncheck a radio.
     *
     * Some libraries, such as Angular Material and Fluent UI, update the state a moment after the
     * click. Playwright's own `check` fails there; this waits for the state.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the control is not actionable in time, or Playwright's
     * error if the click does not check it.
     *
     * @example
     * ```ts
     * await new Checkbox(page.getByRole('checkbox', { name: 'Accept' })).check();
     * ```
     */
    public async check(options?: TActionOptions<'check'>): Promise<void> {
        await settleChecked(
            this.locator,
            true,
            async () => {
                await this.locator.check(options);
            },
            options?.timeout,
        );
    }

    /**
     * Reports whether the control is currently checked.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer {@link Checkable.expectChecked}.
     *
     * @returns `true` if the control is checked; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the control does not exist in time.
     */
    public async isChecked(): Promise<boolean> {
        return await this.locator.isChecked();
    }

    /**
     * Asserts that the control is checked, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the control is still not checked at the timeout.
     */
    public async expectChecked(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeChecked(options);
    }

    /**
     * Asserts that the control is not checked, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the control is still checked at the timeout.
     */
    public async expectUnchecked(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toBeChecked(options);
    }
}
