import { expect, type Locator } from '@playwright/test';
import { Cell, cellsOfRow, cellsWithin, ColumnHeader, Row } from '../../atoms/table/index.ts';
import type { TSortDirection } from '../../atoms/table/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import { resolveDefinition } from '../../atoms/util.ts';
import { spacedText } from '../../../lib/values/index.ts';
import { BaseComponent, ItemMapBuilder } from '../../base/index.ts';
import type {
    ItemGroup,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import { readColumnTexts, type TColumnRef } from './column-texts.ts';
import type { ITableConfig, TTableLocators } from './types.ts';

/**
 * A pattern for a cell's whole text, ignoring extra whitespace.
 *
 * @param text - The text the cell must have.
 * @returns The anchored pattern.
 */
function wholeText(text: string): RegExp {
    return new RegExp(`^\\s*${spacedText(text)}\\s*$`, 'u');
}

/** Builds a table's `columns` map as column headers; `rows` is kept for the data rows. */
const ITEMS = new ItemMapBuilder<ITableConfig, 'columns', ColumnHeader, 'Column'>({
    owner: 'Table',
    key: 'columns',
    role: 'columnheader',
    suffix: 'Column',
    create: (locator) => new ColumnHeader(locator),
    reserved: { rows: 'the data rows' },
});

/**
 * A table, sortable table or grid, following the WAI-ARIA table and grid patterns.
 *
 * @remarks
 * `root` is the element with the `table` or `grid` role (or a container of it). Columns are
 * resolved from the table by exact `columnheader` accessible name, and each column's index is
 * read from its header at the time of use (`aria-colindex`, else position), so reordered columns
 * keep working. Data rows are every `row` that holds no `columnheader` and is not in a `<thead>`;
 * the rows of a table nested in a cell are included. Set `rows` if the table has others, such as a
 * row of filters or a total. Row indexes are zero-based over those rows.
 * Methods that need a column index are asynchronous and read it once.
 *
 * Column lookup: when a header declares `aria-colindex`, each row's cell is matched by its own
 * `aria-colindex`, so sparse indexes (2, 4) work, provided data cells declare it too. Otherwise
 * the header's position is used as the cell ordinal (plain HTML tables). Columns that are not
 * displayed, for example on a small screen, are not counted, and neither are the cells of a table
 * nested in a cell. Unsupported: `colspan`
 * and `rowspan` (cells are not expanded to the columns they cover), `aria-rowindex`, and mixing
 * headers that declare `aria-colindex` with data cells that do not.
 *
 * @example
 * ```ts
 * const table = new Table(page.getByRole('table'), {
 *     columns: { name: 'Name', price: 'Price' },
 * });
 * await table.sortBy('price', 'descending');
 * await table.expectColumnTexts('price', ['£9', '£4']);
 * await table.expectRowCount(2);
 * ```
 *
 * @typeParam TConfig - The table configuration, inferred from the constructor argument.
 * @public
 */
export class Table<TConfig extends ITableConfig> extends BaseComponent<TTableLocators<TConfig>> {
    /** Semantic column headers generated from the configured column map. */
    public readonly columns: TRoleElements<TConfigItems<TConfig, 'columns'>, ColumnHeader>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The columns, looked up and checked by name. */
    readonly #group: ItemGroup<TConfigItemName<TConfig, 'columns'>, ColumnHeader>;
    /** The data rows, as configured or by default. */
    private readonly rows: Locator;
    /** The `table`, `grid` or `treegrid` element: the root itself, or one inside it. */
    private readonly table: Locator;

    /**
     * Creates a table from its container and a column configuration.
     *
     * @param root - The locator for the table or grid, or an element that contains it.
     * @param config - The columns, and optionally the data rows and extra elements.
     * @throws If a column name is reserved, or two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ITableConfig>);
    public constructor(root: Locator, config: TInferableConfig<ITableConfig, ITableConfig>) {
        const maps = ITEMS.build<TConfig>(root, config, { extra: [['rows', 'rows']] });
        const everyRow = root
            .getByRole('row')
            .filter({ hasNot: root.page().getByRole('columnheader') })
            // The only `th` of a table without data rows has no role, so its row looks like data.
            .and(root.page().locator(':not(thead > tr)'));
        const rows = resolveDefinition(root, config.rows, everyRow);

        super(root, { rows, ...maps.locators });
        this.rows = rows;
        const page = root.page();
        this.table = root
            .and(page.getByRole('table').or(page.getByRole('grid')).or(page.getByRole('treegrid')))
            .or(root.getByRole('table'))
            .or(root.getByRole('grid'))
            .or(root.getByRole('treegrid'))
            .first();
        this.columns = maps.items;
        this.elements = maps.elements;
        this.#group = maps.group;
    }

    /**
     * Counts the data rows, excluding header rows. Reads once and does not retry.
     *
     * @returns The number of data rows.
     */
    public async rowCount(): Promise<number> {
        return await this.rows.count();
    }

    /**
     * Asserts the number of data rows, retrying until it matches or the timeout passes.
     *
     * @remarks
     * A count of `0` first requires the table, so it cannot pass on a page without one.
     *
     * @param count - The expected number of data rows.
     * @param options - How long to retry each check.
     * @throws An assertion error if the table is missing or the count differs at the timeout.
     */
    public async expectRowCount(count: number, options?: TAssertionOptions): Promise<void> {
        if (count === 0) {
            await expect(this.table, 'Table is not on the page').toBeAttached(options);
        }
        await expect(this.rows).toHaveCount(count, options);
    }

    /**
     * Asserts that the table is on the page with no data rows, retrying until it is.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if the table is missing or data rows remain at the timeout.
     */
    public async expectEmpty(options?: TAssertionOptions): Promise<void> {
        await this.expectRowCount(0, options);
    }

    /**
     * Wraps one data row.
     *
     * @param index - The zero-based position among the data rows.
     * @returns A {@link Row} for that position.
     */
    public row(index: number): Row {
        return new Row(this.rows.nth(index));
    }

    /**
     * Finds the data row whose cell in a column has the text.
     *
     * @remarks
     * The returned row is located by its content, not by its position: Playwright waits for it and
     * finds it again on every use, so it may load later and stays correct after a re-sort. Only the
     * column's position is read now, once, so find the row again if the columns are reordered.
     *
     * Nothing is checked here: if no row matches, the first action or assertion on the row times
     * out. If several rows match, it fails with Playwright's "strict mode violation" rather than
     * act on whichever comes first. Choose a column that tells the rows apart, or use
     * {@link Table.row} for a position.
     *
     * The cell's DOM text content is matched, which ignores CSS such as `text-transform`, unlike
     * {@link Table.columnTexts}. A string must be the whole text (ignoring extra whitespace). A
     * `RegExp` matches part of it; `^` and `$` include any whitespace around the text.
     *
     * @param column - The configured column name.
     * @param text - The whole cell text, or a pattern.
     * @returns The matching {@link Row}.
     * @throws A Playwright `TimeoutError` if the column header does not exist in time.
     */
    public async rowWhere(
        column: TConfigItemName<TConfig, 'columns'>,
        text: string | RegExp,
    ): Promise<Row> {
        const ref = await this.columnRef(column);
        const page = this.root.page();
        const cells = cellsOfRow(page);
        const cell =
            ref.kind === 'logical'
                ? cells.and(page.locator(`[aria-colindex="${String(ref.index)}"]`)).first()
                : cells.nth(ref.index);
        const hasText = typeof text === 'string' ? wholeText(text) : text;
        return new Row(this.rows.filter({ has: cell.filter({ hasText }) }));
    }

    /**
     * Wraps the cell at a data row and column.
     *
     * @param rowIndex - The zero-based position among the data rows.
     * @param column - The configured column name.
     * @returns The {@link Cell}.
     * @throws A Playwright `TimeoutError` if the column header does not exist in time.
     */
    public async cell(
        rowIndex: number,
        column: TConfigItemName<TConfig, 'columns'>,
    ): Promise<Cell> {
        return this.cellAt(this.row(rowIndex), await this.columnRef(column));
    }

    /**
     * Reads the text of a column in every data row, in one browser call. Does not retry.
     *
     * @remarks
     * A row without a cell for the column is waited for, as any read of a missing element is.
     *
     * @param column - The configured column name.
     * @returns The trimmed cell texts, one per data row, in document order.
     * @throws A Playwright `TimeoutError` if the column header, or a row's cell, does not exist in
     * time.
     */
    public async columnTexts(column: TConfigItemName<TConfig, 'columns'>): Promise<string[]> {
        const ref = await this.columnRef(column);
        const texts = await this.readTexts(ref);
        return await Promise.all(
            texts.map(
                async (text, index) =>
                    text ?? (await this.cellAt(this.row(index), ref).text()).trim(),
            ),
        );
    }

    /**
     * Asserts the text of a column in every data row, retrying until it matches.
     *
     * @remarks
     * A row without a cell for the column, such as a placeholder while the table loads, counts as
     * `null`, which matches no text.
     *
     * @param column - The configured column name.
     * @param texts - The expected trimmed cell texts, in document order.
     * @param options - How long to retry.
     * @throws An assertion error if the texts still differ at the timeout.
     */
    public async expectColumnTexts(
        column: TConfigItemName<TConfig, 'columns'>,
        texts: readonly string[],
        options?: TAssertionOptions,
    ): Promise<void> {
        // Waiting here for a missing cell would use up the time to retry.
        await expect
            .poll(async () => await this.readTexts(await this.columnRef(column)), options)
            .toEqual(texts);
    }

    /**
     * Sorts the table by a column, clicking its header until it reaches the direction.
     *
     * @param column - The configured column name.
     * @param direction - The direction to reach.
     * @throws If the direction is not reached; see {@link ColumnHeader.sortBy}.
     */
    public async sortBy(
        column: TConfigItemName<TConfig, 'columns'>,
        direction: Exclude<TSortDirection, 'other' | 'none'>,
    ): Promise<void> {
        await this.#group.named(column).sortBy(direction);
    }

    /**
     * Asserts a column's `aria-sort` direction, retrying until it matches.
     *
     * @param column - The configured column name.
     * @param direction - The expected direction; `"none"` expects no sort.
     * @param options - How long to retry.
     * @throws An assertion error if the direction still differs at the timeout.
     */
    public async expectSortedBy(
        column: TConfigItemName<TConfig, 'columns'>,
        direction: TSortDirection,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.#group.named(column).expectSorted(direction, options);
    }

    /**
     * Resolves a column to how its cells are found in a row.
     *
     * @remarks
     * A header with a valid `aria-colindex` gives a logical reference, matched against each
     * cell's own `aria-colindex` (correct for sparse indexes). Otherwise the header's rendered
     * position is used as a zero-based ordinal, for ordinary contiguous tables.
     *
     * @param column - The configured column name.
     * @returns The column reference.
     */
    private async columnRef(column: TConfigItemName<TConfig, 'columns'>): Promise<TColumnRef> {
        const header = new Cell(this.#group.named(column).locator);
        const logical = await header.declaredColumnIndex();
        if (logical !== undefined) {
            return { kind: 'logical', index: logical };
        }
        return { kind: 'position', index: (await header.columnIndex()) - 1 };
    }

    /**
     * Reads the text of a column in every data row, without waiting for missing cells.
     *
     * @param ref - The column reference from {@link Table.columnRef}.
     * @returns The trimmed texts, with `null` for a row that has no such cell.
     */
    private async readTexts(ref: TColumnRef): Promise<(string | null)[]> {
        return await readColumnTexts(this.rows, cellsWithin(this.root), ref);
    }

    /**
     * Finds the cell of a row for a resolved column.
     *
     * @param row - The data row.
     * @param ref - The column reference from {@link Table.columnRef}.
     * @returns The {@link Cell}.
     */
    private cellAt(row: Row, ref: TColumnRef): Cell {
        return ref.kind === 'logical' ? row.cellByColumnIndex(ref.index) : row.cell(ref.index);
    }
}
