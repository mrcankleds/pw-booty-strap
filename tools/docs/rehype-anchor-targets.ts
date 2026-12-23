/** The parts of a syntax-tree node this plugin reads. */
interface INode {
    readonly name?: string | null;
    readonly children?: readonly INode[];
    data?: { _mdxExplicitJsx?: boolean };
}

/** Clears MDX's "written as JSX" mark from every `<a>` element at or below the node. */
const unmarkAnchors = (node: INode): void => {
    if (node.name === 'a' && node.data) {
        delete node.data._mdxExplicitJsx;
    }
    node.children?.forEach(unmarkAnchors);
};

/**
 * Rehype plugin: renders the raw `<a id="...">` targets in the API reference with the theme's link
 * component.
 *
 * @remarks
 * TypeDoc writes these targets for table rows such as properties. MDX leaves literal HTML tags out
 * of component mapping, so without this Docusaurus never registers the ids. It then reports every
 * link to them as a broken anchor and omits the scroll offset that clears the sticky navbar.
 *
 * @returns The transformer that updates each page's tree in place.
 */
export const rehypeAnchorTargets = (): ((tree: INode) => void) => unmarkAnchors;
