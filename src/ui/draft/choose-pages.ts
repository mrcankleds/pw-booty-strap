// Offers the pages that a page links to, for `draft --links`.

import type { ILinkedPage } from '../../lib/page-draft.ts';
import {
    ask,
    canAnswer,
    OWN_TERMINAL,
    shellQuote,
    type ITerminal,
} from '../../lib/process/index.ts';
import { LOGGER } from '../../log/index.ts';
import type { IPageToDraft } from './draft-page.ts';
import { classNameOf } from './naming.ts';

/** The most pages to offer. A longer list is hard to choose from. */
const MOST_PAGES = 30;

/** A link that ends the saved login when it is opened. */
const SIGN_OUT = /(?:log|sign)[\s_-]?(?:out|off)\b/iu;

/** The end of a path that is a file and not a page. */
const FILE = /\.(?!(?:html?|php|aspx?|jsp)$)[a-z]\w*$/iu;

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
 * Shows the pages, and asks which to draft. Where nobody can answer, it says which command to run.
 *
 * @param pages - The pages.
 * @param flags - What that command needs besides the addresses, such as ` --language python`.
 * @param terminal - Where the user is. Tests replace it.
 * @returns Those that the user wants.
 *
 * @internal
 */
export async function choosePages(
    pages: readonly IOfferedPage[],
    flags: string,
    terminal: ITerminal = OWN_TERMINAL,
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
    if (!canAnswer(terminal)) {
        const words = offered.map(({ address }) => shellQuote(address));
        LOGGER.info(
            `To draft them, run this with the ones you want:\n  pw-booty-strap draft ${words.join(' ')}${flags}`,
        );
        return [];
    }
    const count = offered.length;
    const chosen = await ask(
        {
            text: 'Which ones? Numbers such as 1 3, all, or nothing to stop: ',
            read: (answer) => readChoice(answer, count),
            hint: `Give numbers from 1 to ${String(count)}.`,
        },
        terminal,
    );
    return (chosen ?? []).flatMap((index) => offered[index] ?? []);
}
