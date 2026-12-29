/** The parts of a syntax-tree node that the remark and rehype plugins read and write. */
export interface INode {
    /** The kind of node, such as `heading`, `code` or `element`. */
    readonly type?: string;
    /** The name of an element of HTML. */
    readonly tagName?: string;
    /** The name of an element that a page writes as JSX. */
    readonly name?: string | null;
    readonly attributes?: readonly unknown[];
    /** The language of a block of code. */
    readonly lang?: string | null;
    readonly value?: string;
    children?: readonly INode[] | undefined;
    properties?: Record<string, unknown>;
    data?: { _mdxExplicitJsx?: boolean };
}

/** Joins the text at or below a node. */
export const textOf = ({ value = '', children = [] }: INode): string =>
    value + children.map(textOf).join('');
