import { expect, type Locator } from '@playwright/test';
import type { TAssertionOptions } from './locator-options.ts';

/**
 * Asserts that an element contains some text, retrying until it does or the timeout passes.
 *
 * @remarks
 * Every partial text assertion (`expectText`, `expectMessage`, `expectTitle` and similar) uses this
 * function. Its exact twin is {@link expectExactText}.
 *
 * @param locator - The element whose text is checked.
 * @param text - A string (substring match, ignoring extra whitespace) or a regular expression.
 * @param options - How long to retry.
 * @throws An assertion error if the text is still missing at the timeout.
 * @internal
 */
export async function expectPartialText(
    locator: Locator,
    text: string | RegExp,
    options?: TAssertionOptions,
): Promise<void> {
    await expect(locator).toContainText(text, options);
}

/**
 * Asserts that an element's whole text matches, retrying until it does or the timeout passes.
 *
 * @remarks
 * Every exact text assertion (`expectExactText`, `expectExactMessage` and similar) uses this
 * function. A regular expression matches anywhere in the text unless it has `^` and `$`.
 *
 * @param locator - The element whose text is checked.
 * @param text - The whole text (ignoring extra whitespace) or a regular expression.
 * @param options - How long to retry.
 * @throws An assertion error if the text still differs at the timeout.
 * @internal
 */
export async function expectExactText(
    locator: Locator,
    text: string | RegExp,
    options?: TAssertionOptions,
): Promise<void> {
    await expect(locator).toHaveText(text, options);
}
