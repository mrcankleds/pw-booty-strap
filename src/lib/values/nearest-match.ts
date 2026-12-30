// Finds what a mistyped command or flag was probably meant to be.

/** The most edits that still count as a typo, however long the word is. */
const MAX_EDITS = 2;

/** How many characters a word needs for each edit allowed in it. */
const CHARACTERS_PER_EDIT = 4;

/**
 * Whether two neighbouring characters changed places.
 *
 * @param from - The first word.
 * @param to - The second word.
 * @param row - How many characters of the first word are compared.
 * @param column - How many characters of the second word are compared.
 * @returns `true` when the last two of each are the same, the other way round.
 */
function isSwap(from: string, to: string, row: number, column: number): boolean {
    return (
        row > 1 &&
        column > 1 &&
        from[row - 1] === to[column - 2] &&
        from[row - 2] === to[column - 1]
    );
}

/**
 * Counts the edits that turn one word into another: a character added, left out or replaced, or two
 * neighbours swapped (the optimal string alignment distance).
 *
 * @param from - The first word.
 * @param to - The second word.
 * @returns The number of edits.
 */
function editDistance(from: string, to: string): number {
    let beforePrevious: readonly number[] = [];
    let previous = Array.from({ length: to.length + 1 }, (_, index) => index);
    for (let row = 1; row <= from.length; row += 1) {
        const current = [row];
        for (let column = 1; column <= to.length; column += 1) {
            const substitution = from[row - 1] === to[column - 1] ? 0 : 1;
            const swapped = isSwap(from, to, row, column) ? beforePrevious[column - 2] : undefined;
            current.push(
                Math.min(
                    (previous[column] ?? row) + 1,
                    (current[column - 1] ?? row) + 1,
                    (previous[column - 1] ?? row) + substitution,
                    (swapped ?? Infinity) + 1,
                ),
            );
        }
        beforePrevious = previous;
        previous = current;
    }
    return previous[to.length] ?? from.length;
}

/**
 * Picks the candidate that a word is most likely a typo of.
 *
 * @remarks
 * One edit is allowed for every four characters of the longer word, up to two. Words of three
 * characters or fewer must therefore match exactly, so that `app` is not taken for `add`, unless
 * `minimumEdits` allows more.
 *
 * @param word - What was typed.
 * @param candidates - The known words.
 * @param minimumEdits - How many edits are allowed however short the word is.
 * @returns The closest candidate within the limit (the first of equals), or `undefined`.
 *
 * @internal
 */
export function nearestMatch(
    word: string,
    candidates: readonly string[],
    minimumEdits = 0,
): string | undefined {
    let best: string | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
        const distance = editDistance(word, candidate);
        const byLength = Math.floor(Math.max(word.length, candidate.length) / CHARACTERS_PER_EDIT);
        const limit = Math.max(minimumEdits, Math.min(MAX_EDITS, byLength));
        if (distance <= limit && distance < bestDistance) {
            best = candidate;
            bestDistance = distance;
        }
    }
    return best;
}

/**
 * Describes the likely intent behind the first unknown `--flag` on a command line.
 *
 * @param argv - The arguments as typed. Anything after `--` is not a flag and is ignored.
 * @param known - The names of the accepted long flags, without dashes.
 * @returns A sentence naming the unknown flag and the closest known one, or `undefined` when there
 * is no unknown flag or nothing is close to it.
 *
 * @internal
 */
export function flagSuggestion(
    argv: readonly string[],
    known: readonly string[],
): string | undefined {
    const end = argv.indexOf('--');
    for (const argument of end === -1 ? argv : argv.slice(0, end)) {
        const name = /^--([^=]+)/u.exec(argument)?.[1];
        if (name !== undefined && !known.includes(name)) {
            // An unknown flag is an error either way, so a guess for a short one does no harm.
            const match = nearestMatch(name, known, 1);
            return match === undefined
                ? undefined
                : `Unknown option --${name}. Did you mean --${match}?`;
        }
    }
    return undefined;
}
