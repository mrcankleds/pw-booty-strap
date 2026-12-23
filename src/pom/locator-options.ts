import type { expect, Locator } from '@playwright/test';

/**
 * The options that Playwright's own `Locator` method takes, such as `force`, `position` and
 * `timeout` for `click`.
 *
 * @remarks
 * Taken from the installed version of Playwright, so the options always match it.
 *
 * @example
 * ```ts
 * import { Element, type TActionOptions } from 'pw-booty-strap/pom';
 *
 * class Thumbnail extends Element {
 *     public async enlarge(options?: TActionOptions<'dblclick'>): Promise<void> {
 *         await this.locator.dblclick(options);
 *     }
 * }
 * ```
 *
 * @typeParam TAction - The `Locator` method, such as `'click'`.
 * @public
 */
export type TActionOptions<
    TAction extends
        | 'check'
        | 'clear'
        | 'click'
        | 'dblclick'
        | 'fill'
        | 'focus'
        | 'hover'
        | 'innerText'
        | 'press'
        | 'pressSequentially'
        | 'selectOption'
        | 'setChecked'
        | 'uncheck',
> =
    Required<Parameters<Locator[TAction]>> extends [...unknown[], infer TOptions]
        ? TOptions
        : never;

/**
 * The options of an assertion that retries: `timeout`, in milliseconds, which defaults to the
 * `expect.timeout` of the Playwright configuration.
 *
 * @example
 * ```ts
 * await dialog.expectVisible({ timeout: 10_000 });
 * ```
 *
 * @public
 */
export type TAssertionOptions = NonNullable<
    Parameters<ReturnType<typeof expect<Locator>>['toBeHidden']>[0]
>;

/**
 * Checks whether a value is a Playwright locator.
 *
 * @remarks
 * Playwright does not export its `Locator` class, so a locator is recognised by its methods.
 *
 * @param value - Any object, such as a locator, a component or a method's options.
 * @returns Whether the value is a locator.
 * @internal
 */
export function isLocator(value: object): value is Locator {
    return 'waitFor' in value && 'getByRole' in value;
}
