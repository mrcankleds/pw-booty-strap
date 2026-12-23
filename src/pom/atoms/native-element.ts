import type { Locator } from '@playwright/test';

/** Matches the element itself when it is a native range input. */
export const NATIVE_RANGE_XPATH = 'xpath=self::input[translate(@type, "ANGE", "ange") = "range"]';

/** Matches the element itself when it is a native progress element. */
export const NATIVE_PROGRESS_XPATH = 'xpath=self::progress';

/**
 * Reports whether an element is a particular native HTML element.
 *
 * @remarks
 * Waits for the element to exist first, so that a missing element is never read as "not native".
 *
 * @param locator - The element to test.
 * @param selfSelector - An `xpath=self::` selector, such as {@link NATIVE_PROGRESS_XPATH}.
 * @returns `true` when the element matches the selector.
 * @throws A Playwright `TimeoutError` if the element does not exist in time.
 * @internal
 */
export async function isNativeElement(locator: Locator, selfSelector: string): Promise<boolean> {
    await locator.waitFor({ state: 'attached' });
    return (await locator.locator(selfSelector).count()) > 0;
}
