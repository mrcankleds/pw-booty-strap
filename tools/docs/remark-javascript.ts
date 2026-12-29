import { stripTypeScriptTypes } from 'node:module';
import { format } from 'prettier';

/** The parts of a syntax-tree node this plugin reads and writes. */
interface INode {
    readonly type: string;
    readonly name?: string;
    readonly attributes?: readonly unknown[];
    readonly lang?: string | null;
    readonly value?: string;
    children?: readonly INode[];
}

/** The name of a file of the reader's own, in a comment or a setting. */
const OWN_FILE = /^(\/\/ \S+)\.ts\b|('tests\/[\w/-]+)\.ts(?=')/gmu;

/** The files that the package writes. They are TypeScript in a JavaScript project too. */
const WRITTEN_FOR_YOU =
    /^\/\/ (?:tests\/api\/|tests\/pages\/page-data\.ts|.*(?:created|written) once)/iu;

/** Writes a sample as JavaScript: without its types, and with the file names of such a project. */
const toJavaScript = async (sample: string): Promise<string> => {
    const code = stripTypeScriptTypes(sample);
    const tidy =
        code === sample
            ? sample
            : await format(code, {
                  parser: 'babel',
                  printWidth: 100,
                  tabWidth: /^ {2}\S/mu.test(sample) ? 2 : 4,
                  singleQuote: true,
              });
    return tidy.trim().replaceAll(OWN_FILE, '$1$2.js');
};

/** The words of a paragraph or a heading. */
const textOf = ({ value = '', children = [] }: INode): string =>
    value + children.map((child) => textOf(child)).join('');

/** The line that opens the examples of a page in the API reference. */
const EXAMPLE = /^Examples?$/u;

/** Puts a sample and its JavaScript version under one switch (`src/components/CodeLanguage.tsx`). */
const switchable = (typed: INode, code: string): INode => ({
    type: 'mdxJsxFlowElement',
    name: 'CodeLanguage',
    attributes: [],
    children: [typed, { ...typed, lang: 'js', value: code }],
});

/**
 * Remark plugin: gives each TypeScript sample that reads differently in JavaScript a second version,
 * with a switch above the two.
 *
 * @remarks
 * The stylesheet shows one of them, by the reader's choice. A sample without a switch is the same in
 * both languages, or is a file that the package writes.
 *
 * @param options - `examplesOnly` is for the API reference, whose other blocks are type signatures.
 *   A sample there that is only a fragment, which cannot be read as a file, stays as it is.
 * @returns The transformer that adds the samples to the top level of a page and to its lists.
 */
export const remarkJavaScript = ({
    examplesOnly = false,
}: { readonly examplesOnly?: boolean } = {}): ((tree: INode) => Promise<void>) => {
    const versionOf = async (sample: string): Promise<string> => {
        try {
            return await toJavaScript(sample);
        } catch (error) {
            if (examplesOnly) {
                return sample;
            }
            throw error;
        }
    };
    /** A sample with its second version, or as it is where the two would not differ. */
    const inBoth = async (node: INode): Promise<INode> => {
        const { lang, value = '' } = node;
        if (lang !== 'ts' || WRITTEN_FOR_YOU.test(value)) {
            return node;
        }
        const code = await versionOf(value);
        // A sample of types alone has nothing left in JavaScript.
        return code === value || code === '' ? node : switchable(node, code);
    };
    const addTo = async (parent: INode): Promise<void> => {
        const children: INode[] = [];
        let inExample = false;
        for (const node of parent.children ?? []) {
            if (node.type === 'heading' || node.type === 'paragraph') {
                inExample = EXAMPLE.test(textOf(node));
            }
            if (node.type !== 'code') {
                await addTo(node);
                children.push(node);
            } else {
                children.push(inExample || !examplesOnly ? await inBoth(node) : node);
            }
        }
        if (parent.children !== undefined) {
            parent.children = children;
        }
    };
    return addTo;
};
