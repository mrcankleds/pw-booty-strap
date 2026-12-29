import type { INode } from './syntax-tree.mts';

/** A flag of a command on its own, such as `--pom`. */
const FLAG = /^--[a-z-]+$/u;

/**
 * Rehype plugin: keeps a flag in a sentence on one line. A browser may otherwise break it after its
 * first hyphen.
 *
 * @returns The transformer that marks each flag with the class `whole`.
 */
export const rehypeWholeFlags = (): ((tree: INode) => void) => {
    const mark = (node: INode): void => {
        const only = node.children?.[0]?.value ?? '';
        if (node.tagName === 'code' && FLAG.test(only)) {
            node.properties = { ...node.properties, className: ['whole'] };
        }
        node.children?.forEach(mark);
    };
    return mark;
};
