/** The parts of a syntax-tree node this plugin reads and writes. */
interface INode {
    readonly tagName?: string;
    readonly value?: string;
    children?: readonly INode[];
}

/** The words that open the list of links at the top of a guide. */
const OPENING = 'On this page:';

/** Tells whether a node is that list: a paragraph that starts with the words in bold. */
const isContents = ({ tagName, children }: INode): boolean => {
    const first = children?.[0];
    return tagName === 'p' && first?.tagName === 'strong' && first.children?.[0]?.value === OPENING;
};

/**
 * Rehype plugin: leaves out the "On this page" links of a guide.
 *
 * @remarks
 * They are for readers on GitHub and npm. The site has its own list beside every article, and above
 * it on a phone.
 *
 * @returns The transformer that removes the paragraph from the top level of a page.
 */
export const rehypeDropContents = (): ((tree: INode) => void) => (tree) => {
    tree.children = tree.children?.filter((node) => !isContents(node));
};
