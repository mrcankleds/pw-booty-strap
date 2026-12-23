import { expect } from '@playwright/test';
import { Cell } from './Cell.ts';
import type { TAssertionOptions } from '../../locator-options.ts';
import type { TAriaRole } from '../types.ts';

/** The attribute that reports whether a grid cell is selected. */
const SELECTED_ATTRIBUTE = 'aria-selected';

/**
 * A semantic wrapper for an element with the `gridcell` role, such as a day in a calendar grid.
 *
 * @remarks
 * Extends {@link Cell}, so {@link Cell.columnIndex} and the inherited element methods are
 * available. {@link GridCell.isSelected} and {@link GridCell.isAriaDisabled} read once and do not
 * retry, whereas the `expect*` methods retry until they pass or time out. The inherited
 * `expectDisabled` and `expectEnabled` honour `aria-disabled` on grid cells.
 *
 * @example
 * ```ts
 * const day = new GridCell(page.getByRole('gridcell', { name: '15' }));
 * await day.select();
 * await day.expectSelected();
 * ```
 *
 * @public
 */
export class GridCell extends Cell {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static override readonly ROLE: TAriaRole = 'gridcell';

    /**
     * Reports whether the cell is currently selected.
     *
     * @returns `true` if `aria-selected` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the cell does not exist in time.
     */
    public async isSelected(): Promise<boolean> {
        return (await this.locator.getAttribute(SELECTED_ATTRIBUTE)) === 'true';
    }

    /**
     * Reports whether the cell is disabled through `aria-disabled`.
     *
     * @returns `true` if `aria-disabled` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the cell does not exist in time.
     */
    public async isAriaDisabled(): Promise<boolean> {
        return (await this.locator.getAttribute('aria-disabled')) === 'true';
    }

    /**
     * Clicks the cell, then asserts that it is selected.
     *
     * @throws A Playwright `TimeoutError` if the cell is not actionable in time, or an assertion
     * error if it is still not selected at the timeout.
     */
    public async select(): Promise<void> {
        await this.click();
        await this.expectSelected();
    }

    /**
     * Asserts that the cell is selected, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still not `"true"` at the timeout.
     */
    public async expectSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the cell is not selected, retrying until it is not or the timeout passes.
     *
     * @remarks
     * A missing `aria-selected` attribute counts as not selected.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still `"true"` at the timeout.
     */
    public async expectNotSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }
}
