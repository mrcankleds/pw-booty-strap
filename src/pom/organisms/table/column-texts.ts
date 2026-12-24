import type { Locator } from '@playwright/test';

/**
 * How a column's cells are found in a row: by declared `aria-colindex`, or by rendered ordinal.
 *
 * @internal
 */
export type TColumnRef =
    | { readonly kind: 'logical'; readonly index: number }
    | { readonly kind: 'position'; readonly index: number };

/**
 * The structural subset of a DOM node read in the page. The project compiles without the DOM
 * library, so this stands in for `HTMLElement`; every optional member is guarded at use.
 */
interface IPageNode {
    /** The upper-case tag name. */
    readonly tagName?: string;
    /** The rendered text, for HTML elements. */
    readonly innerText?: string;
    /** The parent node. */
    readonly parentNode?: IPageNode | null;
    /** The host element, for a shadow root. */
    readonly host?: IPageNode;
    /** Reads an attribute value. */
    readonly getAttribute?: (name: string) => string | null;
}

/**
 * Reads one column's cell text from every row in a single browser call.
 *
 * @remarks
 * Rows and cells are matched by Playwright's role engine, then grouped in the page. A cell belongs
 * to the row around it, not to an outer row whose cell holds a nested table.
 *
 * @param rows - The data rows.
 * @param cells - Every cell of the table.
 * @param ref - How to pick the column's cell in a row.
 * @returns One entry per row, in document order: the trimmed text, or `null` when the row has no
 * such cell (yet).
 * @internal
 */
export async function readColumnTexts(
    rows: Locator,
    cells: Locator,
    ref: TColumnRef,
): Promise<(string | null)[]> {
    return await rows.or(cells).evaluateAll((nodes: readonly IPageNode[], column: TColumnRef) => {
        const isRow = (node: IPageNode): boolean => {
            const role = (node.getAttribute?.('role') ?? '')
                .split(/\s+/)
                .find((token) => /^(row|cell|gridcell|rowheader|columnheader)$/.test(token));
            return role === undefined ? node.tagName === 'TR' : role === 'row';
        };
        const cellsOf = new Map<IPageNode, IPageNode[]>();
        for (const row of nodes.filter(isRow)) {
            cellsOf.set(row, []);
        }
        // Walking up from each cell once keeps a table of thousands of rows fast.
        const allCells = new Set(nodes.filter((node) => !isRow(node)));
        for (const cell of allCells) {
            let current = cell.parentNode ?? cell.host;
            while (current !== undefined && !cellsOf.has(current) && !allCells.has(current)) {
                current = current.parentNode ?? current.host;
            }
            if (current !== undefined) {
                cellsOf.get(current)?.push(cell);
            }
        }
        return [...cellsOf.values()].map((own) => {
            const cell =
                column.kind === 'position'
                    ? own[column.index]
                    : own.find(
                          (candidate) =>
                              candidate.getAttribute?.('aria-colindex') === String(column.index),
                      );
            return cell?.innerText?.trim() ?? null;
        });
    }, ref);
}
