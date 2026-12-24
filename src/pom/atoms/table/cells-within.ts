import type { Locator, Page } from '@playwright/test';

/** Matches a table cell by its tag or role, whether or not it is hidden. */
export const CELL_SELECTOR =
    ':is(td, th):not([role]), [role="cell"], [role="gridcell"], [role="rowheader"], [role="columnheader"]';

/** Matches a cell that is on screen but hidden from assistive technology, so it has no role. */
const UNANNOUNCED_CELL_SELECTOR = `:is(${CELL_SELECTOR})[aria-hidden="true"]:visible`;

/** Matches an element that is not inside another cell of the scope, such as in a nested table. */
const NOT_NESTED_SELECTOR = `:not(:scope :is(${CELL_SELECTOR}) *)`;

/**
 * Finds every table cell inside a scope: the `cell`, `gridcell`, `rowheader` and `columnheader`
 * descendants, in document order.
 *
 * @remarks
 * A cell with `aria-hidden="true"` that is still on screen is included, because it takes up a
 * column. A cell that is not displayed is not.
 *
 * @param scope - Where to search.
 * @returns The cells, with those of nested tables.
 * @internal
 */
export function cellsWithin(scope: Locator | Page): Locator {
    return scope
        .getByRole('cell')
        .or(scope.getByRole('gridcell'))
        .or(scope.getByRole('rowheader'))
        .or(scope.getByRole('columnheader'))
        .or(scope.locator(UNANNOUNCED_CELL_SELECTOR));
}

/**
 * Finds the cells of one row, without those of a table nested in one of them.
 *
 * @param row - The row. Pass the page to build a locator for a `has` filter on rows.
 * @returns The row's own cells, in document order.
 * @internal
 */
export function cellsOfRow(row: Locator | Page): Locator {
    return cellsWithin(row).and(row.locator(NOT_NESTED_SELECTOR));
}
