// Reads the scores in a Lighthouse result, and words the message of a check that fails.

import type { ILighthouseOptions, ILighthouseScores, TLighthouseDevice } from './types.ts';

/**
 * Each score: its option, Lighthouse's name for it, the lowest value that passes by default, and what
 * the title of a test calls it.
 *
 * @internal
 */
export const SCORES: readonly (readonly [
    option: keyof ILighthouseScores,
    id: string,
    minimum: number,
    name: string,
])[] = [
    ['performance', 'performance', 50, 'performance'],
    // The `accessibility` fixture checks more, and a problem should not fail two tests.
    ['accessibility', 'accessibility', 0, 'accessibility'],
    ['bestPractices', 'best-practices', 80, 'best practices'],
    ['seo', 'seo', 80, 'SEO'],
    // Lighthouse calls it "still under development", so an update must not fail tests.
    ['agenticBrowsing', 'agentic-browsing', 0, 'agentic browsing'],
];

/** The most findings that a message lists for one score. The attachment has them all. */
const LISTED_FINDINGS = 5;

/** The lowest score, from 0 to 1, that Lighthouse shows in green. */
const GOOD_SCORE = 0.9;

/**
 * The part of a Lighthouse result that is read.
 *
 * @internal
 */
export interface ILighthouseResult {
    /** The scores, by Lighthouse's name. */
    readonly categories: Readonly<Record<string, ILighthouseCategory>>;
    /** What was looked at, by name. */
    readonly audits: Readonly<Record<string, ILighthouseAudit>>;
}

/** One score of a Lighthouse result. */
interface ILighthouseCategory {
    /** What Lighthouse calls it. */
    readonly title: string;
    /** The score, from 0 to 1, or `null` when there is none. */
    readonly score: number | null;
    /** What it is made of. */
    readonly auditRefs: readonly {
        /** The name of the audit. */
        readonly id: string;
        /** How much it counts. */
        readonly weight: number;
    }[];
}

/** One thing that Lighthouse looked at. */
interface ILighthouseAudit {
    /** What it found. */
    readonly title: string;
    /** The score, from 0 to 1, or `null` when it does not apply. */
    readonly score: number | null;
    /** What it measured, such as `1.2 s`. */
    readonly displayValue?: string | undefined;
}

/**
 * Something that lowers a score.
 *
 * @internal
 */
interface IFinding {
    /** Lighthouse's name for it. */
    readonly audit: string;
    /** What is wrong. */
    readonly title: string;
    /** What was measured, if anything. */
    readonly value: string | undefined;
}

/**
 * A score of a page.
 *
 * @internal
 */
export interface IScore {
    /** What Lighthouse calls it. */
    readonly title: string;
    /** The score, from 0 to 100, or `null` when Lighthouse could not tell. */
    readonly score: number | null;
    /** The lowest score that passes. */
    readonly minimum: number;
    /** What lowers it, the worst first. */
    readonly findings: readonly IFinding[];
}

/**
 * Combines settings for a device. Later ones win, also from what an earlier one says about the device.
 *
 * @param device - How to look at the page.
 * @param all - The settings: those of the config, then those of the check.
 * @returns The scores to check, or `undefined` when the device is turned off.
 *
 * @internal
 */
export function scoresFor(
    device: TLighthouseDevice,
    ...all: readonly ILighthouseOptions[]
): ILighthouseScores | undefined {
    const isOff =
        all.map(({ [device]: own }) => own).findLast((own) => own !== undefined) === false;
    return isOff
        ? undefined
        : all.reduce<ILighthouseScores>(
              (scores, { [device]: own, ...shared }) => ({
                  ...scores,
                  ...shared,
                  ...(typeof own === 'object' ? own : {}),
              }),
              {},
          );
}

/**
 * Finds the lowest scores that pass.
 *
 * @param scores - The settings of the check, as {@link scoresFor} gives them.
 * @returns Lighthouse's name for each score to check, and its lowest value.
 * @throws A `RangeError` for a value that is not a whole number from 0 to 100, because Lighthouse's own
 *   scores go from 0 to 1, and with `0.9` every page would pass.
 *
 * @internal
 */
export function minimumScores(scores: ILighthouseScores): ReadonlyMap<string, number> {
    const minimums = new Map<string, number>();
    for (const [option, id, usual] of SCORES) {
        const { [option]: wanted = true } = scores;
        if (
            typeof wanted === 'number' &&
            !(Number.isInteger(wanted) && wanted >= 0 && wanted <= 100)
        ) {
            throw new RangeError(
                `\`${option}\` in the Lighthouse settings must be \`true\`, \`false\` or a whole number from 0 to 100, such as 80. It is ${String(wanted)}.`,
            );
        }
        if (wanted !== false) {
            minimums.set(id, wanted === true ? usual : wanted);
        }
    }
    return minimums;
}

/**
 * Names the scores that a check needs, for the title of a test. Those that are only reported are left
 * out. A value that is no score is not refused here but by the check, so that it fails only that test.
 *
 * @param device - How to look at the page.
 * @param all - The settings, as for {@link scoresFor}.
 * @returns The scores, such as `performance 50, SEO 80`. Empty when none can fail.
 *
 * @internal
 */
export function neededScores(
    device: TLighthouseDevice,
    ...all: readonly ILighthouseOptions[]
): string {
    const scores = scoresFor(device, ...all);
    if (scores === undefined) {
        return '';
    }
    return SCORES.flatMap(([option, , usual, name]) => {
        const { [option]: wanted = true } = scores;
        const minimum = wanted === true ? usual : Number(wanted);
        return minimum === 0 ? [] : [`${name} ${String(minimum)}`];
    }).join(', ');
}

/**
 * Lists what lowers a score.
 *
 * @param category - The score.
 * @param audits - What was looked at.
 * @returns The findings, those that cost the most first.
 */
function findingsOf(
    category: ILighthouseCategory,
    audits: ILighthouseResult['audits'],
): readonly IFinding[] {
    return category.auditRefs
        .flatMap(({ id, weight }) => {
            const audit = audits[id];
            const score = audit?.score ?? 1;
            return audit === undefined || weight === 0 || score >= GOOD_SCORE
                ? []
                : [{ cost: weight * (1 - score), id, audit }];
        })
        .toSorted((one, other) => other.cost - one.cost)
        .map(({ id, audit }) => ({
            audit: id,
            title: audit.title,
            value: audit.displayValue === '' ? undefined : audit.displayValue,
        }));
}

/**
 * Reads the scores in a result.
 *
 * @param result - The result.
 * @param minimums - The lowest scores that pass, as {@link minimumScores} gives them.
 * @returns Each score that was asked for.
 *
 * @internal
 */
export function readScores(
    result: ILighthouseResult,
    minimums: ReadonlyMap<string, number>,
): readonly IScore[] {
    return [...minimums].map(([id, minimum]) => {
        const category = result.categories[id];
        return category === undefined
            ? { title: id, score: null, minimum, findings: [] }
            : {
                  title: category.title,
                  score: category.score === null ? null : Math.round(category.score * 100),
                  minimum,
                  findings: findingsOf(category, result.audits),
              };
    });
}

/**
 * Whether a score fails the check. One that is missing does, unless it is only reported.
 *
 * @param score - The score.
 * @returns `true` when it is too low.
 *
 * @internal
 */
export function isTooLow(score: IScore): boolean {
    const { score: value, minimum } = score;
    return minimum > 0 && (value === null || value < minimum);
}

/**
 * Sums up a check in one line, so that a report also says what a test that passed has compared.
 *
 * @param scores - The scores.
 * @param device - How the page was looked at.
 * @returns The line, such as `mobile: Performance 62 (at least 40), Accessibility 100`.
 *
 * @internal
 */
export function scoreSummary(scores: readonly IScore[], device: TLighthouseDevice): string {
    const described = scores.map(({ title, score, minimum }) => {
        const needed = minimum > 0 ? ` (at least ${String(minimum)})` : '';
        return `${title} ${score === null ? 'unknown' : String(score)}${needed}`;
    });
    return `${device}: ${described.join(', ')}`;
}

/**
 * Words the message of a failed check.
 *
 * @param scores - The scores that are too low.
 * @param url - The address of the page, without anything private.
 * @param device - How the page was looked at.
 * @returns The message: for each score its value, the lowest that passes, and what lowers it.
 *
 * @internal
 */
export function scoreMessage(
    scores: readonly IScore[],
    url: string,
    device: TLighthouseDevice,
): string {
    const count =
        scores.length === 1
            ? '1 Lighthouse score is too low'
            : `${String(scores.length)} Lighthouse scores are too low`;
    const described = scores.map(({ title, score, minimum, findings }) => {
        const shown = findings.slice(0, LISTED_FINDINGS);
        const rest = findings.length - shown.length;
        return [
            `${title}: ${score === null ? 'no score' : String(score)}, and at least ${String(minimum)} is needed`,
            ...shown.map(
                (finding) =>
                    `   ${finding.title} (${finding.audit}${finding.value === undefined ? '' : `, ${finding.value}`})`,
            ),
            ...(rest > 0 ? [`   and ${String(rest)} more`] : []),
        ].join('\n');
    });
    return [`${count} on ${url} (${device})`, ...described].join('\n\n');
}
