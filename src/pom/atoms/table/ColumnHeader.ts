import { expect } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TAssertionOptions } from '../../locator-options.ts';
import type { TAriaRole } from '../types.ts';
import { appearsWithin, INNER_CONTROL_GRACE_MS } from '../util.ts';

/** The attribute that reports a column's sort direction. */
const SORT_ATTRIBUTE = 'aria-sort';

/** The fields that some tables put in a header, below its title, to filter the column. */
const FIELD_SELECTOR = 'input, select, textarea';

/** Where to click a header that has a field, in pixels from its top left corner. */
const BESIDE_FIELD = { x: 6, y: 6 } as const;

/**
 * A column's sort state, as reported by `aria-sort`; a missing attribute is `"none"`.
 *
 * @public
 */
export type TSortDirection = 'ascending' | 'descending' | 'other' | 'none';

/**
 * A semantic wrapper for an element with the `columnheader` role.
 *
 * @remarks
 * {@link ColumnHeader.sortDirection} reads once and does not retry, whereas
 * {@link ColumnHeader.expectSorted} retries until it passes or times out.
 *
 * @example
 * ```ts
 * const price = new ColumnHeader(page.getByRole('columnheader', { name: 'Price' }));
 * await price.sortBy('descending');
 * await price.expectSorted('descending');
 * ```
 *
 * @public
 */
export class ColumnHeader extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'columnheader';

    /**
     * Reads the column's current sort direction.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer
     * {@link ColumnHeader.expectSorted}.
     *
     * @returns The `aria-sort` value, or `"none"` if it is missing or unrecognised.
     * @throws A Playwright `TimeoutError` if the header does not exist in time.
     */
    public async sortDirection(): Promise<TSortDirection> {
        const value = await this.locator.getAttribute(SORT_ATTRIBUTE);
        return value === 'ascending' || value === 'descending' || value === 'other'
            ? value
            : 'none';
    }

    /**
     * Asserts the column's sort direction, retrying until it matches or the timeout passes.
     *
     * @param direction - The expected direction; `"none"` expects no `aria-sort` (or `"none"`).
     * @param options - How long to retry.
     * @throws An assertion error if the direction still differs at the timeout.
     */
    public async expectSorted(
        direction: TSortDirection,
        options?: TAssertionOptions,
    ): Promise<void> {
        if (direction === 'none') {
            await expect(this.locator).not.toHaveAttribute(
                SORT_ATTRIBUTE,
                /^(ascending|descending|other)$/,
                options,
            );
        } else {
            await expect(this.locator).toHaveAttribute(SORT_ATTRIBUTE, direction, options);
        }
    }

    /**
     * Clicks the header until the column is sorted in the requested direction.
     *
     * @remarks
     * Clicks a button inside the header if there is one; otherwise the header itself, near its top
     * corner when it also holds a field, such as a filter below the title. A header
     * with no button yet is given a short grace period (a quarter of a second) in case the button
     * renders a moment later, so a header that really has none costs that long. Does nothing if
     * the column is already sorted that way. After each click it waits for `aria-sort` to change
     * before it compares, so a slow sort is not clicked a second time.
     *
     * @param direction - The direction to reach.
     * @param maxClicks - The most clicks to try. Defaults to `3`.
     * @param options - How long to wait for `aria-sort` to change after each click.
     * @throws An `Error` if `aria-sort` does not change after a click, or the direction is not
     * reached within `maxClicks`, or a Playwright `TimeoutError` if the header is not actionable
     * in time.
     */
    public async sortBy(
        direction: Exclude<TSortDirection, 'other' | 'none'>,
        maxClicks = 3,
        options?: TAssertionOptions,
    ): Promise<void> {
        if ((await this.sortDirection()) === direction) {
            return;
        }
        const button = this.locator.getByRole('button').first();
        const click = (await appearsWithin(button, INNER_CONTROL_GRACE_MS))
            ? async () => {
                  await button.click();
              }
            : await this.headerClick();
        for (let clicks = 0; clicks < maxClicks; clicks += 1) {
            await this.clickAndAwaitChange(click, direction, options);
            if ((await this.sortDirection()) === direction) {
                return;
            }
        }
        throw new Error(
            `Column did not reach aria-sort="${direction}" after ${String(maxClicks)} click(s); it is "${await this.sortDirection()}".`,
        );
    }

    /**
     * Works out how to click the header itself.
     *
     * @returns The click, which avoids a field in the middle of the header.
     */
    private async headerClick(): Promise<() => Promise<void>> {
        const hasField = (await this.locator.locator(FIELD_SELECTOR).count()) > 0;
        return async () => {
            await this.locator.click(hasField ? { position: BESIDE_FIELD } : undefined);
        };
    }

    /**
     * Clicks once and waits for the sort direction to differ from the one before the click.
     *
     * @param click - Clicks the header, or the button in it.
     * @param direction - The direction being aimed for, for the error message.
     * @param options - How long to wait.
     * @throws An `Error` if the direction does not change in time.
     */
    private async clickAndAwaitChange(
        click: () => Promise<void>,
        direction: TSortDirection,
        options?: TAssertionOptions,
    ): Promise<void> {
        const before = await this.sortDirection();
        await click();
        try {
            await expect
                .poll(async () => await this.sortDirection(), { ...options })
                .not.toBe(before);
        } catch {
            throw new Error(
                `Column did not reach aria-sort="${direction}": it stayed "${before}" after a click.`,
            );
        }
    }
}
