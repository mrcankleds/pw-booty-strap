import type { Locator, Page } from '@playwright/test';

/**
 * Finds every table cell inside a scope: the `cell`, `gridcell`, `rowheader` and `columnheader`
 * descendants, in document order.
 *
 * @param scope - Where to search. Pass the page to build a locator for a `has` filter.
 * @returns The cells.
 * @internal
 */
export function cellsWithin(scope: Locator | Page): Locator {
    return scope
        .getByRole('cell')
        .or(scope.getByRole('gridcell'))
        .or(scope.getByRole('rowheader'))
        .or(scope.getByRole('columnheader'));
}
