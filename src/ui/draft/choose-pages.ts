// Offers the pages that a page links to, for `draft --links`.

import { createInterface } from 'node:readline/promises';
import type { ILinkedPage } from '../../lib/page-draft.ts';
import { shellQuote } from '../../lib/process/index.ts';
import { LOGGER } from '../../log/index.ts';
import type { IPageToDraft } from './draft-page.ts';
import { classNameOf } from './naming.ts';

/** The most pages to offer. A longer list is hard to choose from. */
const MOST_PAGES = 30;

/** A link that ends the saved login when it is opened. */
const SIGN_OUT = /(?:log|sign)[\s_-]?(?:out|off)\b/iu;

/** The end of a path that is a file and not a page. */
const FILE = /\.(?!(?:html?|php|aspx?|jsp)$)[a-z]\w*$/iu;

/** Where the user is. `isTTY` is only set when somebody can answer. */
interface ITerminal {
    /** Where answers come from. */
    readonly input: NodeJS.ReadableStream & { readonly isTTY?: boolean };
    /** Where questions go. */
    readonly output: NodeJS.WritableStream & { readonly isTTY?: boolean };
}

/** A page that can be drafted. */
interface IOfferedPage extends IPageToDraft {
    /** What a visitor reads on the link to it. */
    readonly label: string;
}

/**
 * Picks the links that lead to a page worth drafting: each kind of page once, and none that has a page
 * object already, signs the visitor out or is a file.
 *
 * @param links - The links.
 * @param isFree - Whether the name of a page object is free.
 * @returns The pages, with the names of their page objects.
 *
 * @internal
 */
export function pagesToOffer(
    links: readonly ILinkedPage[],
    isFree: (className: string) => boolean,
): readonly IOfferedPage[] {
    // Two products have the same name, because an id says nothing about the kind of page.
    const pages = new Map<string, IOfferedPage>();
    for (const { address, label } of links) {
        const { pathname } = new URL(address, 'http://localhost');
        const className = classNameOf(address);
        const isPage = !SIGN_OUT.test(address) && !SIGN_OUT.test(label) && !FILE.test(pathname);
        if (isPage && className !== undefined && !pages.has(className) && isFree(className)) {
            pages.set(className, { address, className, label });
        }
    }
    return [...pages.values()];
}

/**
 * Reads which pages the user wants.
 *
 * @param answer - What they typed, such as `1 3`.
 * @param count - How many pages there are.
 * @returns The positions of the pages from 0, or `undefined` when the answer makes no sense.
 *
 * @internal
 */
export function readChoice(answer: string, count: number): readonly number[] | undefined {
    const words = answer.split(/[\s,]+/u).filter((word) => word !== '');
    if (words.length === 1 && words[0]?.toLowerCase() === 'all') {
        return Array.from({ length: count }, (_, index) => index);
    }
    const chosen = words.map((word) => (/^\d+$/u.test(word) ? Number(word) - 1 : -1));
    return chosen.every((index) => index >= 0 && index < count) ? [...new Set(chosen)] : undefined;
}

/**
 * Asks until the answer makes sense.
 *
 * @param count - How many pages there are.
 * @param streams - Where the answer comes from, and where the question goes.
 * @returns The positions of the pages from 0, or none when the input ends.
 */
async function ask(count: number, streams: ITerminal): Promise<readonly number[]> {
    const { input, output } = streams;
    const terminal = createInterface({ input, output });
    // Without this, the question would stay open for ever when the input ends.
    const ended = new AbortController();
    terminal.once('close', () => {
        ended.abort();
    });
    try {
        for (;;) {
            const answer = await terminal
                .question('Which ones? Numbers such as 1 3, all, or nothing to stop: ', {
                    signal: ended.signal,
                })
                .catch(() => '');
            const chosen = readChoice(answer, count);
            if (chosen !== undefined) {
                return chosen;
            }
            output.write(`Give numbers from 1 to ${String(count)}.\n`);
        }
    } finally {
        terminal.close();
    }
}

/**
 * Shows the pages, and asks which to draft. Where nobody can answer, it says which command to run.
 *
 * @param pages - The pages.
 * @param terminal - Where the user is. Tests replace it.
 * @returns Those that the user wants.
 *
 * @internal
 */
export async function choosePages(
    pages: readonly IOfferedPage[],
    terminal: ITerminal = { input: process.stdin, output: process.stdout },
): Promise<readonly IPageToDraft[]> {
    const offered = pages.slice(0, MOST_PAGES);
    const more = pages.length - offered.length;
    LOGGER.info(
        [
            'Pages without a page object:',
            ...offered.map(
                ({ address, label }, index) =>
                    `  ${String(index + 1)}. ${address}${label === '' ? '' : `  "${label}"`}`,
            ),
            ...(more === 0 ? [] : [`  and ${String(more)} more`]),
            '',
        ].join('\n'),
    );
    if (terminal.input.isTTY !== true || terminal.output.isTTY !== true) {
        const words = offered.map(({ address }) => shellQuote(address));
        LOGGER.info(
            `To draft them, run this with the ones you want:\n  pw-booty-strap draft ${words.join(' ')}`,
        );
        return [];
    }
    return (await ask(offered.length, terminal)).flatMap((index) => offered[index] ?? []);
}
