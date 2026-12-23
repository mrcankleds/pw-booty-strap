import { expect } from '@playwright/test';
import { Element } from './Element.ts';
import {
    ARIA_VALUE_MAX,
    ARIA_VALUE_MIN,
    ARIA_VALUE_NOW,
    ARIA_VALUE_TEXT,
    DEFAULT_RANGE_MAX,
    DEFAULT_RANGE_MIN,
    parseNumberAttribute,
} from './util.ts';
import { isNativeElement, NATIVE_PROGRESS_XPATH } from './native-element.ts';
import type { TAriaRole } from './types.ts';
import type { TAssertionOptions } from '../locator-options.ts';

/** The highest value of a native `<progress>` that has no usable `max`. */
const NATIVE_PROGRESS_MAX = 1;

/**
 * A semantic wrapper for an element with the `progressbar` role.
 *
 * @remarks
 * Works with a native `<progress>`, read from its `value` and `max` attributes (a minimum of `0`
 * and a default maximum of `1`), and with an ARIA progress bar, which declares `aria-value*`
 * attributes. A progress bar without a value is indeterminate. The reading methods
 * ({@link ProgressBar.value}, {@link ProgressBar.min}, {@link ProgressBar.max},
 * {@link ProgressBar.percent}, {@link ProgressBar.isIndeterminate}, {@link ProgressBar.valueText})
 * read once and do not retry, whereas the `expect*` methods retry until they pass or time out. Use `expectProgress` rather than the inherited `expectValue`,
 * which is for form controls.
 *
 * @example
 * ```ts
 * const upload = new ProgressBar(page.getByRole('progressbar', { name: 'Upload' }));
 * await upload.expectComplete({ timeout: 30_000 });
 * ```
 *
 * @public
 */
export class ProgressBar extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'progressbar';

    /**
     * Reads the current value: `value` on a native `<progress>`, otherwise `aria-valuenow`.
     *
     * @returns The value, or `undefined` when the bar is indeterminate.
     * @throws A Playwright `TimeoutError` if the bar does not exist in time.
     */
    public async value(): Promise<number | undefined> {
        if (!(await this.isNative())) {
            return parseNumberAttribute(await this.locator.getAttribute(ARIA_VALUE_NOW), undefined);
        }
        const raw = await this.locator.getAttribute('value');
        if (raw === null) {
            return undefined;
        }
        // The browser treats an unreadable value as 0 and keeps it within the range.
        return Math.min(
            Math.max(parseNumberAttribute(raw, DEFAULT_RANGE_MIN), 0),
            await this.max(),
        );
    }

    /**
     * Reads the lowest value: `aria-valuemin`, or `0` for a native `<progress>`.
     *
     * @returns The minimum, or `0` when the attribute is absent.
     * @throws A Playwright `TimeoutError` if the bar does not exist in time.
     */
    public async min(): Promise<number> {
        if (await this.isNative()) {
            return DEFAULT_RANGE_MIN;
        }
        return parseNumberAttribute(
            await this.locator.getAttribute(ARIA_VALUE_MIN),
            DEFAULT_RANGE_MIN,
        );
    }

    /**
     * Reads the highest value: `max` on a native `<progress>`, otherwise `aria-valuemax`.
     *
     * @returns The maximum. When the attribute is absent it is `100`, or `1` for a native
     * `<progress>`.
     * @throws A Playwright `TimeoutError` if the bar does not exist in time.
     */
    public async max(): Promise<number> {
        if (await this.isNative()) {
            const max = parseNumberAttribute(
                await this.locator.getAttribute('max'),
                NATIVE_PROGRESS_MAX,
            );
            return max > 0 ? max : NATIVE_PROGRESS_MAX;
        }
        return parseNumberAttribute(
            await this.locator.getAttribute(ARIA_VALUE_MAX),
            DEFAULT_RANGE_MAX,
        );
    }

    /**
     * Reads the progress as a percentage of the range between the minimum and the maximum.
     *
     * @returns A number from `0` to `100` (not clamped), or `undefined` when indeterminate or when
     * the range is empty.
     * @throws A Playwright `TimeoutError` if the bar does not exist in time.
     */
    public async percent(): Promise<number | undefined> {
        const [value, min, max] = [await this.value(), await this.min(), await this.max()];
        if (value === undefined || max === min) {
            return undefined;
        }
        return ((value - min) / (max - min)) * 100;
    }

    /**
     * Reports whether the bar is indeterminate, that is, has no current value.
     *
     * @returns `true` when there is no current value.
     * @throws A Playwright `TimeoutError` if the bar does not exist in time.
     */
    public async isIndeterminate(): Promise<boolean> {
        return (await this.value()) === undefined;
    }

    /**
     * Reads the human-readable value (`aria-valuetext`).
     *
     * @returns The text, or `null` when the attribute is absent.
     * @throws A Playwright `TimeoutError` if the bar does not exist in time.
     */
    public async valueText(): Promise<string | null> {
        return await this.locator.getAttribute(ARIA_VALUE_TEXT);
    }

    /**
     * Asserts the current value, retrying until it matches or the timeout passes.
     *
     * @param value - The expected value.
     * @param options - How long to retry.
     * @throws An assertion error if the value still differs at the timeout.
     */
    public async expectProgress(value: number, options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeAttached(options);
        if (await this.isNative()) {
            await expect
                .poll(async () => await this.value(), {
                    ...options,
                    message: `Expected the progress bar to be at ${String(value)}.`,
                })
                .toBe(value);
        } else {
            await expect(this.locator).toHaveAttribute(ARIA_VALUE_NOW, String(value), options);
        }
    }

    /**
     * Asserts that the bar is complete, that is, its value equals its maximum.
     *
     * @remarks
     * Reads the value and the maximum again on every try, so a maximum that changes is followed.
     * Retries until it holds or the timeout passes; give a longer timeout for slow work.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the value is still below the maximum at the timeout.
     */
    public async expectComplete(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeAttached(options);
        await expect
            .poll(async () => (await this.value()) === (await this.max()), {
                ...options,
                message: 'Expected the progress bar to be complete.',
            })
            .toBe(true);
    }

    /**
     * Asserts that the bar is indeterminate, retrying until it has no value.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the bar still has a value at the timeout.
     */
    public async expectIndeterminate(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeAttached(options);
        const attribute = (await this.isNative()) ? 'value' : ARIA_VALUE_NOW;
        await expect(this.locator).not.toHaveAttribute(attribute, /.*/, options);
    }

    /**
     * Reports whether the bar is a native `<progress>`.
     *
     * @returns `true` for a `<progress>` element.
     */
    private async isNative(): Promise<boolean> {
        return await isNativeElement(this.locator, NATIVE_PROGRESS_XPATH);
    }
}
