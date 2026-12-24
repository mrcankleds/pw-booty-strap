import type { Locator } from '@playwright/test';
import { CELL_SELECTOR } from './cells-within.ts';

/** Matches a table row by its tag or role. */
const ROW_SELECTOR = 'tr:not([role]), [role="row"]';

/**
 * The structural subset of a DOM element read in the page. The project compiles without the DOM
 * library, so this stands in for `Element`.
 */
interface IPageElement {
    /** The parent element, or `null` at the top of a document or shadow root. */
    readonly parentElement: IPageElement | null;
    /** The child elements. */
    readonly children: ArrayLike<IPageElement>;
    /** The boxes that the element takes up on the page; none if it is not displayed. */
    readonly getClientRects: () => ArrayLike<unknown>;
    /** Reports whether the element matches a selector. */
    readonly matches: (selector: string) => boolean;
    /** Finds the nearest matching element, from this one upwards. */
    readonly closest: (selector: string) => IPageElement | null;
    /** Finds the matching descendants, in document order. */
    readonly querySelectorAll: (selector: string) => ArrayLike<IPageElement>;
}

/**
 * Counts the columns before a cell: the earlier cells of its row that take up a column.
 *
 * @remarks
 * A cell that is not displayed takes up no column. One that is only invisible or hidden from
 * assistive technology does. Cells of a table nested in an earlier cell are not counted.
 *
 * @param cell - The cell. It is waited for.
 * @returns The zero-based position.
 * @internal
 */
export async function columnPosition(cell: Locator): Promise<number> {
    return await cell.evaluate(
        (target: IPageElement, selectors: { readonly cell: string; readonly row: string }) => {
            const row = target.parentElement?.closest(selectors.row) ?? target.parentElement;
            if (row === null) {
                return 0;
            }
            const hasBox = (element: IPageElement): boolean => element.getClientRects().length > 0;
            // With `display: contents`, only what is inside the cell has a box.
            const isDisplayed = (element: IPageElement): boolean =>
                hasBox(element) || Array.from(element.children).some(hasBox);
            const isOwn = (element: IPageElement): boolean => {
                let outer = element.parentElement;
                while (outer !== null && outer !== row) {
                    if (outer.matches(selectors.cell)) {
                        return false;
                    }
                    outer = outer.parentElement;
                }
                return true;
            };
            const own = Array.from(row.querySelectorAll(selectors.cell)).filter(isOwn);
            const before = own.includes(target) ? own.slice(0, own.indexOf(target)) : [];
            return before.filter(isDisplayed).length;
        },
        { cell: CELL_SELECTOR, row: ROW_SELECTOR },
    );
}
