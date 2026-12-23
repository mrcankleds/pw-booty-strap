import { expect, type Locator } from '@playwright/test';
import type { TActionOptions, TAssertionOptions } from './locator-options.ts';
import { expectExactText, expectPartialText } from './text-assertions.ts';

/**
 * A thin wrapper around one Playwright `Locator`, with a few intention-revealing helpers.
 *
 * @remarks
 * Each helper maps onto a single Playwright call, so nothing is hidden. The assertions are
 * web-first: they retry until they pass or time out. For anything not covered here, use {@link BaseLocator.locator}.
 *
 * Actions reject with a Playwright `TimeoutError` if the element is not actionable in time.
 * Assertions reject with an assertion error if the expectation still does not hold in time.
 * Actions take the same options as Playwright's own method, and assertions take a `timeout`.
 *
 * @example
 * ```ts
 * const save = new BaseLocator(page.getByRole('button', { name: 'Save' }));
 * await save.click();
 * await save.expectDisabled({ timeout: 10_000 });
 * ```
 *
 * @public
 */
export class BaseLocator {
    /** The underlying Playwright locator, for anything this class does not wrap. */
    public readonly locator: Locator;

    /**
     * Wraps a locator.
     *
     * @param locator - The locator to wrap.
     */
    public constructor(locator: Locator) {
        this.locator = locator;
    }

    /**
     * Clicks the element, waiting until it is actionable.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the element is not actionable in time.
     */
    public async click(options?: TActionOptions<'click'>): Promise<void> {
        await this.locator.click(options);
    }

    /**
     * Moves the pointer over the element, waiting until it is actionable.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the element is not actionable in time.
     */
    public async hover(options?: TActionOptions<'hover'>): Promise<void> {
        await this.locator.hover(options);
    }

    /**
     * Focuses the element and presses a key or key combination.
     *
     * @param key - A key name such as `"Enter"`, or a combination such as `"Control+A"`.
     * @param options - Playwright's options for the action, such as `delay` or `timeout`.
     * @throws A Playwright `TimeoutError` if the element cannot be focused in time.
     */
    public async press(key: string, options?: TActionOptions<'press'>): Promise<void> {
        await this.locator.press(key, options);
    }

    /**
     * Reads the text the element shows, as the user would see it.
     *
     * @remarks
     * This reads once and does not retry. To check text, prefer {@link BaseLocator.expectText}.
     *
     * @param options - How long to wait for the element to exist.
     * @returns The element's `innerText`.
     * @throws A Playwright `TimeoutError` if the element does not exist in time.
     */
    public async text(options?: TActionOptions<'innerText'>): Promise<string> {
        return await this.locator.innerText(options);
    }

    /**
     * Asserts that the element is visible, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the element is still not visible at the timeout.
     */
    public async expectVisible(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeVisible(options);
    }

    /**
     * Asserts that the element is hidden or absent, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the element is still visible at the timeout.
     */
    public async expectHidden(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeHidden(options);
    }

    /**
     * Asserts that the element contains some text, retrying until it does or the timeout passes.
     *
     * @remarks
     * For the element's whole text, use {@link BaseLocator.expectExactText}.
     *
     * @param text - A string (substring match) or a regular expression.
     * @param options - How long to retry.
     * @throws An assertion error if the text is still missing at the timeout.
     */
    public async expectText(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expectPartialText(this.locator, text, options);
    }

    /**
     * Asserts the element's whole text, retrying until it matches or the timeout passes.
     *
     * @remarks
     * Extra whitespace is ignored. A regular expression matches anywhere in the text unless it has
     * `^` and `$`. For part of the text, use {@link BaseLocator.expectText}.
     *
     * @param text - The whole text, or a regular expression.
     * @param options - How long to retry.
     * @throws An assertion error if the text still differs at the timeout.
     */
    public async expectExactText(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectExactText(this.locator, text, options);
    }

    /**
     * Asserts that an input has a value, retrying until it does or the timeout passes.
     *
     * @param value - A string (exact match) or a regular expression.
     * @param options - How long to retry.
     * @throws An assertion error if the value still differs at the timeout.
     */
    public async expectValue(value: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveValue(value, options);
    }

    /**
     * Asserts how many elements match, retrying until the count is right or the timeout passes.
     *
     * @param count - The expected number of matches.
     * @param options - How long to retry.
     * @throws An assertion error if the count still differs at the timeout.
     */
    public async expectCount(count: number, options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveCount(count, options);
    }

    /**
     * Asserts that the element is enabled, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the element is still disabled at the timeout.
     */
    public async expectEnabled(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeEnabled(options);
    }

    /**
     * Asserts that the element is disabled, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the element is still enabled at the timeout.
     */
    public async expectDisabled(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeDisabled(options);
    }
}
