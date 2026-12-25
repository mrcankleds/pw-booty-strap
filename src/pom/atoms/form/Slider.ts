import { expect } from '@playwright/test';
import { Element } from '../Element.ts';
import {
    ARIA_VALUE_MAX,
    ARIA_VALUE_MIN,
    ARIA_VALUE_NOW,
    ARIA_VALUE_TEXT,
    DEFAULT_RANGE_MAX,
    DEFAULT_RANGE_MIN,
    parseNumberAttribute,
} from '../util.ts';
import type { TAriaRole } from '../types.ts';
import { isNativeElement, NATIVE_RANGE_XPATH } from '../native-element.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/**
 * Drops the rounding error of a sum of decimals, so that `0.1 + 0.2` is `0.3`.
 *
 * @param value - The value.
 * @returns The value with 12 significant digits.
 */
function withoutRoundingError(value: number): number {
    return Number(value.toPrecision(12));
}

/**
 * A semantic wrapper for an element with the `slider` role (one thumb).
 *
 * @remarks
 * Works with a native `input type="range"`, whose value and range are read from the input, and
 * with an ARIA slider, which declares them in `aria-value*` attributes.
 *
 * The reading methods read once and do not retry, whereas the `expect*` methods retry until they
 * pass or time out. Actions use the keyboard, as a user would: the slider is focused, then keys
 * are pressed. An ARIA slider's script must therefore handle the arrow, `Home` and `End` keys.
 * The exception is {@link Slider.setValue} on a native range input, which fills the value.
 * `expectValueNow` is named so as not to clash with the inherited {@link BaseLocator.expectValue},
 * which is for form controls.
 *
 * @example
 * ```ts
 * const volume = new Slider(page.getByRole('slider', { name: 'Volume' }));
 * await volume.setValue(30);
 * await volume.expectValueNow(30);
 * ```
 *
 * @public
 */
export class Slider extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'slider';

    /**
     * Reads the current value: a native range input's value, otherwise `aria-valuenow`.
     *
     * @returns The value.
     * @throws An `Error` if `aria-valuenow` is absent or not a number, or a Playwright
     * `TimeoutError` if the slider does not exist in time.
     */
    public async value(): Promise<number> {
        const value = parseNumberAttribute(
            (await this.isNative())
                ? await this.locator.inputValue()
                : await this.locator.getAttribute(ARIA_VALUE_NOW),
            undefined,
        );
        if (value === undefined) {
            throw new Error(`The slider has no numeric ${ARIA_VALUE_NOW}.`);
        }
        return value;
    }

    /**
     * Reads the lowest value: `min` on a native range input, otherwise `aria-valuemin`.
     *
     * @returns The minimum, or `0` when the attribute is absent.
     * @throws A Playwright `TimeoutError` if the slider does not exist in time.
     */
    public async min(): Promise<number> {
        return parseNumberAttribute(
            await this.locator.getAttribute((await this.isNative()) ? 'min' : ARIA_VALUE_MIN),
            DEFAULT_RANGE_MIN,
        );
    }

    /**
     * Reads the highest value: `max` on a native range input, otherwise `aria-valuemax`.
     *
     * @returns The maximum, or `100` when the attribute is absent.
     * @throws A Playwright `TimeoutError` if the slider does not exist in time.
     */
    public async max(): Promise<number> {
        return parseNumberAttribute(
            await this.locator.getAttribute((await this.isNative()) ? 'max' : ARIA_VALUE_MAX),
            DEFAULT_RANGE_MAX,
        );
    }

    /**
     * Reads the human-readable value (`aria-valuetext`).
     *
     * @returns The text, or `null` when the attribute is absent.
     * @throws A Playwright `TimeoutError` if the slider does not exist in time.
     */
    public async valueText(): Promise<string | null> {
        return await this.locator.getAttribute(ARIA_VALUE_TEXT);
    }

    /**
     * Reads the orientation (`aria-orientation`).
     *
     * @returns `'vertical'` when declared so; otherwise `'horizontal'`, the default for sliders.
     * @throws A Playwright `TimeoutError` if the slider does not exist in time.
     */
    public async orientation(): Promise<'horizontal' | 'vertical'> {
        return (await this.locator.getAttribute('aria-orientation')) === 'vertical'
            ? 'vertical'
            : 'horizontal';
    }

    /**
     * Presses `ArrowRight` to raise the value.
     *
     * @param steps - How many times to press the key. Defaults to `1`.
     * @throws A Playwright `TimeoutError` if the slider is not actionable in time.
     */
    public async increment(steps = 1): Promise<void> {
        await this.pressRepeatedly('ArrowRight', steps);
    }

    /**
     * Presses `ArrowLeft` to lower the value.
     *
     * @param steps - How many times to press the key. Defaults to `1`.
     * @throws A Playwright `TimeoutError` if the slider is not actionable in time.
     */
    public async decrement(steps = 1): Promise<void> {
        await this.pressRepeatedly('ArrowLeft', steps);
    }

    /**
     * Presses `Home` to move to the minimum.
     *
     * @param options - Playwright's options for the action, such as `timeout`.
     * @throws A Playwright `TimeoutError` if the slider is not actionable in time.
     */
    public async toMinimum(options?: TActionOptions<'press'>): Promise<void> {
        await this.press('Home', options);
    }

    /**
     * Presses `End` to move to the maximum.
     *
     * @param options - Playwright's options for the action, such as `timeout`.
     * @throws A Playwright `TimeoutError` if the slider is not actionable in time.
     */
    public async toMaximum(options?: TActionOptions<'press'>): Promise<void> {
        await this.press('End', options);
    }

    /**
     * Moves the slider to a value.
     *
     * @remarks
     * A native range input is filled with the value. An ARIA slider is moved with the keyboard:
     * `Home` or `End` when the target is the minimum or maximum, otherwise an arrow key until
     * `aria-valuenow` equals the target.
     *
     * @param target - The value to reach.
     * @throws An `Error` if the target is outside the slider's range, or is not reachable because
     * the value stops changing or steps past the target.
     */
    public async setValue(target: number): Promise<void> {
        const [min, max] = [await this.min(), await this.max()];
        if (Number.isNaN(target) || target < min || target > max) {
            throw new Error(
                `Cannot set the slider to ${String(target)}: its range is ${String(min)} to ${String(max)}.`,
            );
        }
        if (await this.isNative()) {
            await this.fillValue(target);
        } else if (target === min) {
            await this.toMinimum();
        } else if (target === max) {
            await this.toMaximum();
        } else {
            await this.stepTowards(target);
        }
        await this.expectValueNow(target);
    }

    /**
     * Asserts the current value, retrying until it matches or the timeout passes.
     *
     * @remarks
     * A script that adds up decimal steps can report `0.30000000000000004`, which counts as `0.3`.
     *
     * @param value - The expected value.
     * @param options - How long to retry.
     * @throws An assertion error if the value still differs at the timeout.
     */
    public async expectValueNow(value: number, options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toBeAttached(options);
        if (await this.isNative()) {
            await expect(this.locator).toHaveValue(String(value), options);
        } else {
            await expect
                .poll(
                    async () => {
                        const now = await this.locator.getAttribute(ARIA_VALUE_NOW);
                        return withoutRoundingError(parseNumberAttribute(now, Number.NaN));
                    },
                    { ...options, message: `${ARIA_VALUE_NOW} of ${String(this.locator)}` },
                )
                .toBe(withoutRoundingError(value));
        }
    }

    /**
     * Asserts the human-readable value, retrying until it matches or the timeout passes.
     *
     * @param text - The expected `aria-valuetext`, as exact text or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the text still differs at the timeout.
     */
    public async expectValueText(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect(this.locator).toHaveAttribute(ARIA_VALUE_TEXT, text, options);
    }

    /**
     * Reports whether the slider is a native range input.
     *
     * @returns `true` for `input type="range"`.
     */
    private async isNative(): Promise<boolean> {
        return await isNativeElement(this.locator, NATIVE_RANGE_XPATH);
    }

    /**
     * Fills a native range input, failing if the value does not become the target.
     *
     * @param target - The value to reach.
     */
    private async fillValue(target: number): Promise<void> {
        try {
            await this.locator.fill(String(target));
        } catch (error: unknown) {
            // Playwright reports a value between two steps as malformed.
            if (!(error instanceof Error && error.message.includes('Malformed value'))) {
                throw error;
            }
        }
        const current = await this.value();
        if (current !== target) {
            throw new Error(
                `Cannot set the slider to ${String(target)}: its steps jump past it to ${String(current)}.`,
            );
        }
    }

    /**
     * Presses one key several times.
     *
     * @param key - The key to press.
     * @param times - How many presses.
     */
    private async pressRepeatedly(key: string, times: number): Promise<void> {
        for (let press = 0; press < times; press += 1) {
            await this.press(key);
        }
    }

    /**
     * Presses arrow keys until the value equals the target, failing if it stalls or overshoots.
     *
     * @param target - The value to reach.
     */
    private async stepTowards(target: number): Promise<void> {
        const wanted = withoutRoundingError(target);
        let current = withoutRoundingError(await this.value());
        while (current !== wanted) {
            const direction = wanted > current ? 1 : -1;
            await this.press(direction > 0 ? 'ArrowRight' : 'ArrowLeft');
            const previous = current;
            current = await this.waitForChangeFrom(previous, target);
            if ((current - wanted) * direction > 0) {
                throw new Error(
                    `Cannot set the slider to ${String(target)}: its steps jump from ${String(previous)} past it to ${String(current)}.`,
                );
            }
        }
    }

    /**
     * Waits for the value to differ from a previous reading.
     *
     * @param previous - The value before the key press.
     * @param target - The value being aimed for, for the error message.
     * @returns The new value.
     * @throws An `Error` if the value does not change in time.
     */
    private async waitForChangeFrom(previous: number, target: number): Promise<number> {
        try {
            await expect
                .poll(async () => withoutRoundingError(await this.value()))
                .not.toBe(previous);
        } catch {
            throw new Error(
                `Cannot set the slider to ${String(target)}: its value stopped changing at ${String(previous)}.`,
            );
        }
        return withoutRoundingError(await this.value());
    }
}
