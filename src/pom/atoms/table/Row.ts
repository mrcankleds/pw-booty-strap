import type { Locator } from '@playwright/test';
import { Cell } from './Cell.ts';
import { cellsOfRow } from './cells-within.ts';
import { Selectable } from '../Selectable.ts';
import type { TAriaRole } from '../types.ts';

/**
 * A semantic wrapper for an element with the `row` role, in a table, grid or tree grid.
 *
 * @remarks
 * {@link Row.isSelected} and {@link Row.cellTexts} read once and do not retry, whereas the
 * `expect*` methods retry until they pass or time out. Cells are the row's `cell`, `gridcell`,
 * `rowheader` and `columnheader` descendants, in document order, without the cells of a table
 * nested in one of them. Cells that are not displayed are left out.
 *
 * @example
 * ```ts
 * const row = new Row(page.getByRole('row', { name: /Ada/ }));
 * await row.expectSelected();
 * console.log(await row.cellTexts());
 * await row.cell(1).expectText('Engineer');
 * ```
 *
 * @public
 */
export class Row extends Selectable {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'row';

    /** The row's cells, in document order. */
    private readonly cells: Locator;

    /**
     * Creates a row wrapper for one Playwright locator.
     *
     * @param locator - The row locator to wrap.
     */
    public constructor(locator: Locator) {
        super(locator);
        this.cells = cellsOfRow(locator);
    }

    /**
     * Reads the visible text of each cell in the row.
     *
     * @remarks
     * This reads once and does not retry.
     *
     * @returns The trimmed cell texts, in document order.
     * @throws A Playwright `TimeoutError` if the row does not exist in time.
     */
    public async cellTexts(): Promise<string[]> {
        await this.locator.waitFor();
        const texts = await this.cells.allInnerTexts();
        return texts.map((text) => text.trim());
    }

    /**
     * Wraps one cell of the row.
     *
     * @param index - The zero-based position among the row's cells.
     * @returns A {@link Cell} for that position.
     */
    public cell(index: number): Cell {
        return new Cell(this.cells.nth(index));
    }

    /**
     * Wraps the cell that declares a logical column number.
     *
     * @remarks
     * Matches the cell's own `aria-colindex`, so it stays correct when columns are sparse or
     * virtualised. Cells that do not declare `aria-colindex` never match. Unsupported:
     * `colspan` and `rowspan` (a spanning cell matches only its own declared index, not
     * the columns it covers) and `aria-rowindex`.
     *
     * @param columnIndex - The one-based `aria-colindex` to match.
     * @returns A {@link Cell} for the first matching cell; it matches nothing if none declares it.
     */
    public cellByColumnIndex(columnIndex: number): Cell {
        const declaring = this.locator.locator(`[aria-colindex="${String(columnIndex)}"]`);
        return new Cell(this.cells.and(declaring).first());
    }
}
