// What `draft` and the test that looks at the page for it must agree on.

import { escapeRegExp } from './values/index.ts';

/**
 * The file, among the results, with what was on the page.
 *
 * @internal
 */
export const PAGE_LOOK_FILE = 'look.json';

/**
 * The file, among the results, with the pages that a page links to.
 *
 * @internal
 */
export const PAGE_LINKS_FILE = 'links.json';

/**
 * A page that another page links to.
 *
 * @internal
 */
export interface ILinkedPage {
    /** Its path, or its whole address when it is not below the `baseURL`. */
    readonly address: string;
    /** What a visitor reads there. */
    readonly label: string;
}

/**
 * Finds an element by its ARIA role and, when it has one, its accessible name.
 *
 * @internal
 */
export interface IRoleQuery {
    /** The role. */
    readonly role: string;
    /** The name, or a piece of it. Without it, the role alone finds the element. */
    readonly name?: string | undefined;
    /**
     * Which piece `name` is, when it is not all of it: the start, because the rest changes, such as a
     * number of items, or any part, because the rest cannot be seen, such as an icon.
     */
    readonly piece?: 'part' | 'start' | undefined;
    /** The level of a heading. */
    readonly level?: number | undefined;
}

/**
 * One thing on a page that a draft can name.
 *
 * @internal
 */
export interface IPagePart extends IRoleQuery {
    /** The area to look inside, when the whole page has more than one such element. */
    readonly within?: IRoleQuery | undefined;
    /** The columns of a table, or the options of a dropdown. */
    readonly items?: readonly string[] | undefined;
}

/**
 * An area of a page, such as its header, and what is in it: a landmark or dialog, `form` for a form
 * without a name, or `main` for everything else.
 *
 * @internal
 */
export interface IPageArea extends IRoleQuery {
    /** Whether every part can be located inside this one landmark. */
    readonly scoped?: true;
    /** What is in it, in the order of the page. */
    readonly parts: readonly IPagePart[];
}

/**
 * Why a draft leaves something out: it is one of many in a list or table, its name looks personal or
 * may change, it has no name, others have the same name, or its area is full.
 *
 * @internal
 */
export type TLeftOutReason = 'repeated' | 'changing' | 'unnamed' | 'ambiguous' | 'tooMany';

/**
 * What was on a page.
 *
 * @internal
 */
export interface IPageLook {
    /** The path for the page object: from the `baseURL` when the page is below it. */
    readonly path: string;
    /** The areas that have anything to name. */
    readonly areas: readonly IPageArea[];
    /** How many things were left out, by reason. */
    readonly leftOut: Readonly<Partial<Record<TLeftOutReason, number>>>;
}

/**
 * Why a page cannot be seen, so that there is nothing to draft from.
 *
 * @internal
 */
export interface IPageLookProblem {
    /** Where the visitor was sent instead. */
    readonly sentTo?: string | undefined;
    /** The status that the server answered with. */
    readonly status?: number | undefined;
    /** What went wrong otherwise. */
    readonly problem?: string | undefined;
}

/**
 * Writes the pattern for a name of which only a piece is known.
 *
 * @param name - The piece.
 * @param piece - Which piece it is.
 * @returns The source of a regular expression.
 *
 * @internal
 */
export function namePattern(name: string, piece: 'part' | 'start'): string {
    return `${piece === 'start' ? '^' : ''}${escapeRegExp(name)}`;
}
