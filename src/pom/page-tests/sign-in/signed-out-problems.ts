// Compares what somebody without a sign-in saw with what `page-data.ts` says.

import { partIsListed } from '../page-parts.ts';
import { isRefusal, type ISignedOutLook } from './look-signed-out.ts';

/** What a page should keep from somebody without a sign-in. */
interface IExpectedOfPage {
    /** The name of the page object. */
    readonly name: string;
    /** `true` for the whole page, or else the names of the parts. */
    readonly needsSignIn: true | readonly string[];
    /** The parts that nobody sees when the page has just opened. */
    readonly hiddenAtFirst: readonly string[];
}

/**
 * Finds what is wrong with a page that should be closed.
 *
 * @param expected - The page.
 * @param look - What was seen there.
 * @returns The problems.
 */
function problemsOfClosed(expected: IExpectedOfPage, look: ISignedOutLook): readonly string[] {
    const { name, hiddenAtFirst } = expected;
    if (look.problem !== undefined) {
        return [];
    }
    const usual = look.parts.filter((part) => !partIsListed(part, hiddenAtFirst));
    if (usual.length === 0) {
        return [`${name} opened, and has no parts to tell whether it shows anything`];
    }
    return look.visible
        .filter((part) => usual.includes(part))
        .map((part) => `${name} shows "${part}"`);
}

/**
 * Finds what is wrong with a page that should be open, but for some of its parts.
 *
 * @param expected - The page.
 * @param hidden - Those parts.
 * @param look - What was seen there.
 * @returns The problems.
 */
function problemsOfPartlyOpen(
    expected: IExpectedOfPage,
    hidden: readonly string[],
    look: ISignedOutLook,
): readonly string[] {
    const { name, hiddenAtFirst } = expected;
    if (look.problem !== undefined) {
        const { sentTo, status } = look.problem;
        const what = sentTo === undefined ? `answered ${String(status)}` : `led to ${sentTo}`;
        return [`${name} ${what}. If all of it needs a sign-in now, set \`needsSignIn: true\``];
    }
    const others = look.parts.filter(
        (part) => !partIsListed(part, hidden) && !partIsListed(part, hiddenAtFirst),
    );
    // On a page that shows nothing at all, hidden parts prove nothing.
    return others.length > 0 && !others.some((part) => look.visible.includes(part))
        ? [`${name} shows none of its other parts either, such as "${others[0] ?? ''}"`]
        : look.visible
              .filter((part) => partIsListed(part, hidden))
              .map((part) => `${name} shows "${part}"`);
}

/**
 * Finds what a page shows to somebody without a sign-in, and should not.
 *
 * @param expected - What the page should keep from them.
 * @param look - What they saw.
 * @returns The problems, or none when all is well.
 *
 * @internal
 */
export function signedOutProblems(
    expected: IExpectedOfPage,
    look: ISignedOutLook,
): readonly string[] {
    const { name, needsSignIn } = expected;
    if (look.problem !== undefined && !isRefusal(look.problem)) {
        return [`${name} answered ${String(look.problem.status)}, which is not a refusal`];
    }
    return needsSignIn === true
        ? problemsOfClosed(expected, look)
        : problemsOfPartlyOpen(expected, needsSignIn, look);
}
