import { expect } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/** The attribute that reports whether the current value is invalid. */
const INVALID_ATTRIBUTE = 'aria-invalid';

/** Matches a natively required field or one marked with `aria-required`. */
const REQUIRED_SELECTOR = ':required, [aria-required="true"]';

/**
 * A semantic wrapper for a text `input` or `textarea`.
 *
 * @remarks
 * Given an accessible name, `defineElement` finds any of the roles that a text field can have:
 * `textbox`, `searchbox` (`type="search"`) and `spinbutton` (`type="number"`). Playwright treats a
 * password field as a `textbox`, so its name works too.
 *
 * {@link TextInput.value} reads once and does not retry, whereas the `expect*` methods (including
 * `expectValue`, inherited from {@link BaseLocator}) retry until they pass or time out.
 *
 * Actions reject with a Playwright `TimeoutError` if the field is not actionable in time.
 * Assertions reject with an assertion error if the expectation still does not hold in time.
 *
 * @example
 * ```ts
 * const email = new TextInput(page.getByLabel('Email'));
 * await email.fill('ada@example.com');
 * await email.expectValue('ada@example.com');
 * ```
 *
 * @public
 */
export class TextInput extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'textbox';

    /**
     * Replaces the contents of the field.
     *
     * @param value - The text to enter.
     * @param options - Playwright's options for the action, such as `timeout`.
     * @throws A Playwright `TimeoutError` if the field is not an editable input in time.
     *
     * @example
     * ```ts
     * await new TextInput(page.getByLabel('Name')).fill('Ada');
     * ```
     */
    public async fill(value: string, options?: TActionOptions<'fill'>): Promise<void> {
        await this.locator.fill(value, options);
    }

    /**
     * Empties the field.
     *
     * @param options - Playwright's options for the action, such as `timeout`.
     * @throws A Playwright `TimeoutError` if the field is not an editable input in time.
     *
     * @example
     * ```ts
     * await new TextInput(page.getByLabel('Name')).clear();
     * ```
     */
    public async clear(options?: TActionOptions<'clear'>): Promise<void> {
        await this.locator.clear(options);
    }

    /**
     * Reads the current value once, without retrying.
     *
     * @returns The field's current value.
     * @throws A Playwright `TimeoutError` if the field does not exist in time.
     */
    public async value(): Promise<string> {
        return await this.locator.inputValue();
    }

    /**
     * Asserts that the field is empty, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the field still has a value at the timeout.
     */
    public async expectEmpty(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveValue('', options);
    }

    /**
     * Asserts that the field is marked invalid with `aria-invalid="true"`.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the field is still not marked invalid at the timeout.
     */
    public async expectInvalid(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(INVALID_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the field is not marked invalid, that is, `aria-invalid` is absent or not `"true"`.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the field is still marked invalid at the timeout.
     */
    public async expectValid(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(INVALID_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the field is required, by the `required` attribute or `aria-required="true"`.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the field is still not required at the timeout.
     */
    public async expectRequired(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator.and(this.locator.page().locator(REQUIRED_SELECTOR))).toHaveCount(
            1,
            options,
        );
    }
}
