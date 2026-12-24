import { columnPosition } from './column-position.ts';
import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';

/**
 * A semantic wrapper for a table or grid cell (`cell`, `gridcell`, `rowheader` or `columnheader`).
 *
 * @remarks
 * Mostly exists so that {@link Row.cell} returns a meaningful type. Reading its text, clicking it
 * and the rest are inherited from {@link Element}.
 *
 * @example
 * ```ts
 * const price = new Cell(page.getByRole('cell', { name: '£4.00' }));
 * console.log(await price.columnIndex());
 * ```
 *
 * @public
 */
export class Cell extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'cell';

    /**
     * Reads the cell's declared logical column number, if it has one.
     *
     * @remarks
     * The logical number is `aria-colindex`, which can be sparse (a grid that renders only
     * columns 2 and 4 declares 2 and 4). It is not a position among rendered siblings. This reads
     * once and does not retry.
     *
     * @returns The positive integer `aria-colindex`, or `undefined` if absent or invalid.
     * @throws A Playwright `TimeoutError` if the cell does not exist in time.
     */
    public async declaredColumnIndex(): Promise<number | undefined> {
        const declared = Number.parseInt(
            (await this.locator.getAttribute('aria-colindex')) ?? '',
            10,
        );
        return Number.isInteger(declared) && declared > 0 ? declared : undefined;
    }

    /**
     * Reports the cell's one-based column position.
     *
     * @remarks
     * Uses `aria-colindex` when it is a valid number (a logical column number, which may differ
     * from the rendered position; see {@link Cell.declaredColumnIndex}); otherwise the cell's
     * position among the cells of its row. Cells that are not displayed (`display: none`) are not
     * counted. This reads once and does not retry.
     *
     * @returns The one-based column index.
     * @throws A Playwright `TimeoutError` if the cell does not exist in time.
     */
    public async columnIndex(): Promise<number> {
        return (await this.declaredColumnIndex()) ?? (await columnPosition(this.locator)) + 1;
    }
}
