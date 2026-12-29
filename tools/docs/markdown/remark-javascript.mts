import { stripTypeScriptTypes } from 'node:module';
import { format } from 'prettier';
import { type INode, textOf } from './syntax-tree.mts';

/** The name of a file of the reader's own, in the comment above its code. */
const FILE_COMMENT = /^(\/\/ \S+)\.ts\b/gmu;

/** The path of a file of the reader's own, in a setting. */
const FILE_SETTING = /('tests\/[\w/-]+)\.ts(?=')/gu;

/** The files that the package writes. They are TypeScript in a JavaScript project too. */
const WRITTEN_FOR_YOU =
    /^\/\/ (?:tests\/api\/|tests\/pages\/page-data\.ts|.*(?:created|written) once)/iu;

/** Takes the types out of a sample. One without types stays as it is. */
const withoutTypes = async (sample: string): Promise<string> => {
    const code = stripTypeScriptTypes(sample);
    if (code === sample) {
        return sample;
    }
    const tidy = await format(code, {
        parser: 'babel',
        printWidth: 100,
        tabWidth: /^ {2}\S/mu.test(sample) ? 2 : 4,
        singleQuote: true,
    });
    return tidy.trim();
};

/** Gives the reader's own files the names that they have in a JavaScript project. */
const withJavaScriptFiles = (code: string): string =>
    code.replaceAll(FILE_COMMENT, '$1.js').replaceAll(FILE_SETTING, '$1.js');

/** A line with such a path, after its indentation. */
const SETTING_LINE = /^( *)(?=.*'tests\/[\w/-]+\.ts')/gmu;

/** Names both files where nothing else differs. A path stays one that works when it is copied. */
const withBothFiles = (code: string): string =>
    code.replaceAll(SETTING_LINE, '$1// .ts or .js\n$1').replaceAll(FILE_COMMENT, '$1.(js|ts)');

/** The line that opens the examples of a page in the API reference. */
const EXAMPLE = /^Examples?$/u;

/**
 * Puts a sample and its JavaScript version under one switch (`src/components/CodeLanguage.tsx`). Both
 * are `ts` blocks, so that they have the same colours.
 */
const switchable = (typed: INode, code: string): INode => ({
    type: 'mdxJsxFlowElement',
    name: 'CodeLanguage',
    attributes: [],
    children: [typed, { ...typed, value: code }],
});

/**
 * Remark plugin: gives each TypeScript sample whose code differs in JavaScript a second version, with
 * a switch above the two.
 *
 * @remarks
 * The stylesheet shows one of them, by the reader's choice. A sample without a switch is the same in
 * both languages, or is a file that the package writes. Where only the names of files would differ, the
 * one sample names both, as in `playwright.config.(js|ts)`.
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
            return await withoutTypes(sample);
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
        if (lang === 'js') {
            // The site colours JavaScript by rules of its own. These are the same words.
            return { ...node, lang: 'ts' };
        }
        if (lang !== 'ts' || WRITTEN_FOR_YOU.test(value)) {
            return node;
        }
        const code = await versionOf(value);
        // A sample of types alone has nothing left in JavaScript.
        if (code === '') {
            return node;
        }
        return code === value
            ? { ...node, value: withBothFiles(value) }
            : switchable(node, withJavaScriptFiles(code));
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
