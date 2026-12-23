import type { Logger } from 'typedoc';
import { format } from 'prettier';

/** The widest line that fits the column. */
const WIDTH = 80;

/** Prettier settings for code on a page: the repository's style. */
const FORMAT = {
    parser: 'typescript',
    semi: true,
    singleQuote: true,
    tabWidth: 4,
} as const;

/** Marks the place of a block until its code is formatted. */
const PLACEHOLDER = /@@code-block-(\d+)@@/g;

/** A way of turning a fragment into code that Prettier can parse, and back. */
interface IFragment {
    /** Completes the fragment. */
    readonly wrap: (code: string) => string;
    /** Removes what {@link IFragment.wrap} added from the formatted code. */
    readonly unwrap: (code: string) => string;
    /** The width that {@link IFragment.wrap} adds to the fragment's first or every line. */
    readonly added: number;
}

/** Removes one level of indentation. */
const dedent = (code: string): string => code.replace(/^ {4}/gm, '');

/** What a piece of code is, which decides how it can be parsed on its own. */
export type TFragmentKind =
    'statement' | 'member' | 'constructor' | 'signature' | 'interface' | 'generics';

/** How each kind of code is formatted. */
const FRAGMENTS: Readonly<Record<TFragmentKind, IFragment>> = {
    /** A complete statement, such as an import or a type alias. */
    statement: { wrap: (code) => code, unwrap: (code) => code, added: 0 },
    /** Members of a class or interface. */
    member: {
        wrap: (code) => `declare abstract class Wrapper {\n${code}\n}`,
        unwrap: (code) => dedent(code.replace(/^.*\n/, '').replace(/\}\s*$/, '')),
        added: 4,
    },
    /** A call with `new`. */
    constructor: {
        wrap: (code) => code.replace(/^new /gm, 'function '),
        unwrap: (code) => code.replace(/^function /gm, 'new '),
        added: 5,
    },
    /** Call or construct signatures of an interface. */
    signature: {
        wrap: (code) => `interface Wrapper {\n${code}\n}`,
        unwrap: (code) => dedent(code.replace(/^.*\n/, '').replace(/\}\s*$/, '')),
        added: 4,
    },
    /** The first line of an interface, without its members. */
    interface: {
        wrap: (code) => `${code} {}`,
        unwrap: (code) => code.replace(/\s*\{\}\s*$/, ''),
        added: 3,
    },
    /** A list of type parameters in angle brackets. */
    generics: {
        wrap: (code) => `type Wrapper${code} = 0;`,
        unwrap: (code) => code.replace(/^type Wrapper/, '').replace(/ = 0;\s*$/, ''),
        added: 'type Wrapper = 0;'.length,
    },
};

/**
 * Collects the code on one page while it renders, then formats it all.
 *
 * @remarks
 * Prettier is asynchronous but TypeDoc themes render synchronously, so each block is a placeholder
 * until {@link CodeBlocks.fill} runs just before the page is written.
 */
export class CodeBlocks {
    /** The unformatted code of each block, by placeholder number. */
    private readonly blocks: { readonly kind: TFragmentKind; readonly code: string }[] = [];
    /** Where a fragment that Prettier cannot parse is reported. */
    private readonly logger: Logger;

    /**
     * Starts with no blocks.
     *
     * @param logger - Reports code that cannot be formatted.
     */
    public constructor(logger: Logger) {
        this.logger = logger;
    }

    /**
     * Adds a code block.
     *
     * @param kind - What the code is, so that it can be parsed on its own.
     * @param code - The unformatted code.
     * @returns The text to put on the page for now.
     */
    public add(kind: TFragmentKind, code: string): string {
        this.blocks.push({ kind, code });
        return `@@code-block-${String(this.blocks.length - 1)}@@`;
    }

    /**
     * Replaces every placeholder with its formatted code block.
     *
     * @param markdown - The rendered page.
     * @returns The finished page.
     */
    public async fill(markdown: string): Promise<string> {
        const formatted = await Promise.all(
            this.blocks.map(async ({ kind, code }) => this.format(kind, code)),
        );
        return markdown.replace(
            PLACEHOLDER,
            (_match, index: string) => `\`\`\`ts\n${formatted[Number(index)] ?? ''}\n\`\`\``,
        );
    }

    /** Formats one fragment, or reports it and returns it unchanged. */
    private async format(kind: TFragmentKind, code: string): Promise<string> {
        const { wrap, unwrap, added } = FRAGMENTS[kind];
        const at = async (printWidth: number): Promise<string> =>
            unwrap(await format(wrap(code), { ...FORMAT, printWidth })).trim();
        try {
            // Code that fits on one line without its wrapper stays on one line.
            const wide = await at(WIDTH + added);
            return !wide.includes('\n') && wide.length <= WIDTH ? wide : await at(WIDTH);
        } catch {
            this.logger.warn(`Prettier could not format this ${kind}: ${code}`);
            return code;
        }
    }
}
