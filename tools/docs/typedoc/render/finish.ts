import { findProblems } from './guard.ts';

/** Lets the right-hand contents list reach the names inside each group. */
const FRONT_MATTER = '---\ntoc_max_heading_level: 4\n---';

/**
 * Completes a rendered page and checks it.
 *
 * @param markdown - The page, with its code blocks filled in.
 * @returns The page with its front matter, and what is wrong with it.
 */
export const finishPage = (
    markdown: string,
): { readonly contents: string; readonly problems: readonly string[] } => ({
    contents: `${FRONT_MATTER}\n\n${markdown}\n`,
    problems: findProblems(markdown),
});
