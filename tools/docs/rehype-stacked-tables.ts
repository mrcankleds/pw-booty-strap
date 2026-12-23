/** The parts of a syntax-tree node this plugin reads and writes. */
interface INode {
    readonly tagName?: string;
    readonly value?: string;
    readonly children?: readonly INode[];
    properties?: Record<string, unknown>;
}

/** The ARIA role of each table element. */
const ROLES: Readonly<Record<string, string>> = {
    table: 'table',
    thead: 'rowgroup',
    tbody: 'rowgroup',
    tr: 'row',
    th: 'columnheader',
    td: 'cell',
};

/** Lists the elements with a tag name at or below the node. */
const elements = (node: INode, tagName: string): readonly INode[] => [
    ...(node.tagName === tagName ? [node] : []),
    ...(node.children ?? []).flatMap((child) => elements(child, tagName)),
];

/** Joins the text at or below the node. */
const textOf = (node: INode): string =>
    node.value ?? (node.children ?? []).map((child) => textOf(child)).join('');

/** Adds a role to every table element at or below the node. */
const addRoles = (node: INode): void => {
    const role = ROLES[node.tagName ?? ''];
    if (role !== undefined) {
        node.properties = { ...node.properties, role };
    }
    node.children?.forEach(addRoles);
};

/** Prepares one table for stacking. */
const prepare = (table: INode): void => {
    addRoles(table);
    const headers = elements(table, 'th').map(textOf);
    // With two columns, the first names what the second describes, so neither needs a label.
    if (headers.length < 3) {
        return;
    }
    for (const row of elements(table, 'tr')) {
        for (const [index, cell] of elements(row, 'td').entries()) {
            if (index > 0) {
                cell.properties = { ...cell.properties, 'data-label': headers[index] };
            }
        }
    }
};

/**
 * Rehype plugin: prepares tables for phones, where the stylesheet stacks each row's cells.
 *
 * @remarks
 * Stacking hides the header row, so in a table of three or more columns each cell carries its
 * column's name as `data-label`, which the stylesheet prints above it. Browsers stop treating
 * restyled tables as tables, so explicit roles keep them readable to screen readers.
 *
 * @returns The transformer that updates each page's tree in place.
 */
export const rehypeStackedTables = (): ((tree: INode) => void) => (tree) => {
    elements(tree, 'table').forEach(prepare);
};
