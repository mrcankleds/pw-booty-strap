// Decides which of axe's findings fail a check, and words the message.

import { safeUrl } from '../../log/format.ts';
import type { IAccessibilityOptions, TAccessibilityImpact, TAccessibilityMode } from './types.ts';

/** The impacts, from least to most. */
const IMPACTS: readonly TAccessibilityImpact[] = ['minor', 'moderate', 'serious', 'critical'];

/** The most elements that a message lists for one problem. The attachment has them all. */
const LISTED_ELEMENTS = 5;

/** The attribute conditions in axe's selectors, such as `[href$="orders?token=…"]`. */
const ATTRIBUTE_VALUE = /(\[[^\]=~|^$*"]+[~|^$*]?=)"(?:[^"\\]|\\.)*"/gu;

/** The attributes whose values come from the developer, and say which element it is. */
const TELLING_ATTRIBUTE = /^\[(?:role|type)=/u;

/**
 * An element that has a problem.
 *
 * @internal
 */
interface IProblemElement {
    /** A selector that finds it, as {@link safeSelector} gives it. */
    readonly target: string;
    /** The positions in `known` of the entries that cover it. */
    readonly knownAs: readonly number[];
}

/**
 * A rule that the page breaks.
 *
 * @internal
 */
export interface IProblem {
    /** The rule's name. */
    readonly rule: string;
    /** What the rule asks for. */
    readonly help: string;
    /** A page that explains it. */
    readonly helpUrl: string;
    /** How bad it is, or nothing when axe does not say. */
    readonly impact: string | null | undefined;
    /** The elements that break it. */
    readonly elements: readonly IProblemElement[];
    /** The colours in which the page has it, when it does not have it in its usual ones. */
    readonly mode?: TAccessibilityMode;
}

/**
 * Leaves out what a page has in its usual colours too, so that nothing is reported twice.
 *
 * @param mode - The other colours.
 * @param found - The problems that the page has in them.
 * @param usual - The problems that it has in its usual colours.
 * @returns The problems that only the other colours have.
 *
 * @internal
 */
export function onlyInMode(
    mode: TAccessibilityMode,
    found: readonly IProblem[],
    usual: readonly IProblem[],
): readonly IProblem[] {
    const known = new Set(
        usual.flatMap(({ rule, elements }) => elements.map(({ target }) => `${rule} ${target}`)),
    );
    return found
        .map((problem) => ({
            ...problem,
            mode,
            elements: problem.elements.filter(
                ({ target }) => !known.has(`${problem.rule} ${target}`),
            ),
        }))
        .filter(({ elements }) => elements.length > 0);
}

/**
 * Leaves the values of attributes out of a selector, because a link, a label or a field can hold what
 * a user typed or a token.
 *
 * @param selector - The selector that axe made.
 * @returns The selector, in which `…` stands for each value other than a role or a type.
 *
 * @internal
 */
export function safeSelector(selector: string): string {
    return selector.replaceAll(ATTRIBUTE_VALUE, (condition, start: string) =>
        TELLING_ATTRIBUTE.test(condition) ? condition : `${start}"…"`,
    );
}

/**
 * Shortens the address of a page to what may be in a report.
 *
 * @param url - The address.
 * @returns The address without credentials, query values and fragment, or `undefined` when it is not
 *   a web address, because a `data:` address holds the page itself.
 *
 * @internal
 */
export function safePageUrl(url: string): string | undefined {
    return /^https?:/iu.test(url) ? safeUrl(url) : undefined;
}

/**
 * Lists the problems that fail a check: bad enough, and not known.
 *
 * @param problems - Everything that axe found.
 * @param failOn - The least bad problem that fails the check.
 * @returns The problems, each with only the elements that are not known. The worst come first.
 *
 * @internal
 */
export function failingProblems(
    problems: readonly IProblem[],
    failOn: NonNullable<IAccessibilityOptions['failOn']>,
): readonly IProblem[] {
    if (failOn === 'never') {
        return [];
    }
    const least = IMPACTS.indexOf(failOn);
    // A problem without an impact is taken seriously rather than lost.
    const rank = ({ impact }: IProblem): number => {
        const found = IMPACTS.findIndex((name) => name === impact);
        return found === -1 ? IMPACTS.length : found;
    };
    return problems
        .filter((problem) => rank(problem) >= least)
        .map((problem) => ({
            ...problem,
            elements: problem.elements.filter(({ knownAs }) => knownAs.length === 0),
        }))
        .filter(({ elements }) => elements.length > 0)
        .sort((one, other) => rank(other) - rank(one));
}

/**
 * Words the message of a failed check.
 *
 * @param problems - The problems that fail it.
 * @param url - The address of the page, as {@link safePageUrl} gives it.
 * @returns The message: for each problem the rule, the elements and where to read more.
 *
 * @internal
 */
export function problemMessage(problems: readonly IProblem[], url: string | undefined): string {
    const count =
        problems.length === 1
            ? '1 accessibility problem'
            : `${String(problems.length)} accessibility problems`;
    const described = problems.map(({ rule, help, helpUrl, impact, elements, mode }, index) => {
        const shown = elements.slice(0, LISTED_ELEMENTS).map(({ target }) => `   ${target}`);
        const rest = elements.length - shown.length;
        return [
            `${String(index + 1)}. ${help} (${rule}, ${impact ?? 'unrated'})${mode === undefined ? '' : ` in ${mode} mode`}`,
            ...shown,
            ...(rest > 0 ? [`   and ${String(rest)} more`] : []),
            `   ${helpUrl}`,
        ].join('\n');
    });
    return [url === undefined ? count : `${count} on ${url}`, ...described].join('\n\n');
}
