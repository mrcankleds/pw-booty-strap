// Reads the scores in a Lighthouse result, and words the message of a check that fails.

import { isRecord, nearestMatch } from '../../lib/values/index.ts';
import type {
    ILighthouseOptions,
    ILighthouseScores,
    TLighthouseCheck,
    TLighthouseDevice,
} from './types.ts';

/**
 * Each score: its option, Lighthouse's name for it, the lowest value that passes by default, and what
 * the title of a test calls it.
 *
 * @internal
 */
export const SCORES: readonly (readonly [
    option: keyof ILighthouseScores,
    id: string,
    minimum: Exclude<TLighthouseCheck, false>,
    name: string,
])[] = [
    ['performance', 'performance', 50, 'performance'],
    // The `accessibility` fixture checks more, and a problem should not fail two tests.
    ['accessibility', 'accessibility', 'report', 'accessibility'],
    ['bestPractices', 'best-practices', 80, 'best practices'],
    ['seo', 'seo', 80, 'SEO'],
    // Lighthouse calls it "still under development", so an update must not fail tests.
    ['agenticBrowsing', 'agentic-browsing', 'report', 'agentic browsing'],
];

/** Names used in settings, in the order of the generated config. */
const SCORE_NAMES = SCORES.map(([name]) => name);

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
    for (const options of all) {
        const problem = lighthouseProblem(options, 'Lighthouse settings');
        if (problem !== undefined) {
            throw new Error(problem);
        }
    }
    const isOff =
        all.map(({ [device]: own }) => own).findLast((own) => own !== undefined) === false;
    return isOff
        ? undefined
        : all.reduce<ILighthouseScores>(
              (scores, { [device]: own }) => ({
                  ...scores,
                  ...(typeof own === 'object' ? own : {}),
              }),
              {},
          );
}

/**
 * Explains how to change a score to a supported setting.
 *
 * @param value - The score, before validation.
 * @param path - Where it was set.
 * @returns The problem, if any.
 */
function scoreProblem(value: unknown, path: string): string | undefined {
    if (value === true) {
        return `Remove \`${path}\` to use its default score.`;
    }
    if (value === 0) {
        return `Set \`${path}\` to \`'report'\` to show the score without failing.`;
    }
    return value === undefined ||
        value === 'report' ||
        value === false ||
        (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100)
        ? undefined
        : `\`${path}\` must be \`'report'\`, \`false\` or a whole number from 1 to 100.`;
}

/**
 * Checks all settings for a device.
 *
 * @param options - The device setting.
 * @param path - Where the device was set.
 * @returns The first problem, if any.
 */
function deviceProblem(options: unknown, path: string): string | undefined {
    if (options === undefined || typeof options === 'boolean') {
        return undefined;
    }
    if (!isRecord(options)) {
        return `\`${path}\` must be a boolean or an object with scores.`;
    }
    for (const [name, value] of Object.entries(options)) {
        if (!SCORE_NAMES.some((known) => known === name)) {
            const meant = nearestMatch(name, SCORE_NAMES, 1);
            const hint = meant === undefined ? '' : ` Did you mean \`${meant}\`?`;
            return `\`${path}.${name}\` is not a Lighthouse score.${hint}`;
        }
        const problem = scoreProblem(value, `${path}.${name}`);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

/**
 * Checks one top-level Lighthouse setting.
 *
 * @param name - The name of the setting.
 * @param value - The value of the setting.
 * @param path - Where the options were set.
 * @param replacementPath - Where to put migrated shared scores.
 * @returns The problem, if any.
 */
function optionProblem(
    name: string,
    value: unknown,
    path: string,
    replacementPath: string,
): string | undefined {
    const option = `${path}.${name}`;
    if (name === 'desktop' || name === 'mobile') {
        return deviceProblem(value, option);
    }
    if (name === 'fullReport') {
        return value === undefined || typeof value === 'boolean'
            ? undefined
            : `\`${option}\` must be a boolean.`;
    }
    if (SCORE_NAMES.some((key) => key === name)) {
        if (value === true) {
            return scoreProblem(value, option);
        }
        const desktop = `${replacementPath}.desktop.${name}`;
        const mobile = `${replacementPath}.mobile.${name}`;
        const setting = value === 0 ? " and set both to `'report'`" : '';
        return `Move \`${option}\` under both \`${desktop}\` and \`${mobile}\`${setting}.`;
    }
    return `\`${option}\` is not a Lighthouse setting.`;
}

/**
 * Checks the shape of Lighthouse settings and gives replacements for settings from 0.5.
 *
 * @param options - The settings, before validation.
 * @param path - Where they were set.
 * @param replacementPath - Where to put migrated shared settings.
 * @returns The first problem, if any.
 *
 * @internal
 */
export function lighthouseProblem(
    options: unknown,
    path: string,
    replacementPath = path,
): string | undefined {
    if (!isRecord(options)) {
        return `\`${path}\` must be an object with settings for \`desktop\`, \`mobile\` or \`fullReport\`.`;
    }
    for (const [key, value] of Object.entries(options)) {
        const problem = optionProblem(key, value, path, replacementPath);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

/**
 * Finds the lowest scores that pass. A zero minimum is used internally to report a score.
 *
 * @param scores - The settings of the check, as {@link scoresFor} gives them.
 * @returns Lighthouse's name for each score to check, and its lowest value.
 * @throws A `RangeError` for an unsupported setting.
 *
 * @internal
 */
export function minimumScores(scores: ILighthouseScores): ReadonlyMap<string, number> {
    const minimums = new Map<string, number>();
    for (const [option, id, usual] of SCORES) {
        const { [option]: wanted = usual } = scores;
        const problem = scoreProblem(wanted, option);
        if (problem !== undefined) {
            throw new RangeError(problem);
        }
        if (wanted !== false) {
            minimums.set(id, wanted === 'report' ? 0 : wanted);
        }
    }
    return minimums;
}

/**
 * Names the scores that a check needs, for the title of a test. Those that are only reported are left
 * out.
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
    const minimums = minimumScores(scores);
    return SCORES.flatMap(([, id, , name]) => {
        const minimum = minimums.get(id);
        return minimum === undefined || minimum === 0 ? [] : [`${name} ${String(minimum)}`];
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
