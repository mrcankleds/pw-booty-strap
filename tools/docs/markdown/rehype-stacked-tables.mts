import { type INode, textOf } from './syntax-tree.mts';

/** The ARIA role of each table element. */
const ROLES: Readonly<Record<string, string>> = {
    table: 'table',
    thead: 'rowgroup',
    tbody: 'rowgroup',
    tr: 'row',
    th: 'columnheader',
    td: 'cell',
};

/** The most characters of code that a first column keeps on one line. Longer code is a message. */
const LONGEST_NAME = 30;

/** Lists the elements with a tag name at or below the node. */
const elements = (node: INode, tagName: string): readonly INode[] => [
    ...(node.tagName === tagName ? [node] : []),
    ...(node.children ?? []).flatMap((child) => elements(child, tagName)),
];

/** Adds a role to every table element at or below the node. */
const addRoles = (node: INode): void => {
    const role = ROLES[node.tagName ?? ''];
    if (role !== undefined) {
        node.properties = { ...node.properties, role };
    }
    node.children?.forEach(addRoles);
};

/** Marks the long messages in a table, so that the stylesheet lets them wrap. */
const markMessages = (table: INode): void => {
    for (const code of elements(table, 'code')) {
        if (textOf(code).length > LONGEST_NAME) {
            code.properties = { ...code.properties, className: ['message'] };
        }
    }
};

/** Prepares one table for its panel and for stacking. */
const prepare = (table: INode): void => {
    addRoles(table);
    markMessages(table);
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

/** Puts every table below the node in a panel, which has the border and scrolls a wide table. */
const addPanels = (node: INode): void => {
    node.children = node.children?.map((child) => {
        if (child.tagName !== 'table') {
            addPanels(child);
            return child;
        }
        prepare(child);
        return {
            type: 'element',
            tagName: 'div',
            properties: { className: ['table-panel'] },
            children: [child],
        };
    });
};

/**
 * Rehype plugin: puts each table in a panel, and prepares it for phones, where the stylesheet
 * stacks each row's cells.
 *
 * @remarks
 * Stacking hides the header row, so in a table of three or more columns each cell carries its
 * column's name as `data-label`, which the stylesheet prints above it. Browsers stop treating
 * restyled tables as tables, so explicit roles keep them readable to screen readers.
 *
 * @returns The transformer that updates each page's tree in place.
 */
export const rehypeStackedTables = (): ((tree: INode) => void) => addPanels;
