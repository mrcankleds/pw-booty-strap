// The one list of what `ui` can hold: it checks a config, and new projects start with what it says.
// By hand and not with Zod, which projects with only page objects do not have.
//
// To add a kind of test, add it to `IUiOptions` and here. It is then on by default, checked, completed
// by editors and part of new configs. `emit-page-tests.ts` writes the test itself.

import type { PlaywrightTestConfig } from '@playwright/test';
import type { IUiOptions, IUiWords } from '../define-config.ts';
import { isRecord, isUnknownArray, nearestMatch } from '../lib/values/index.ts';
import type { IAccessibilityOptions } from '../pom/accessibility/index.ts';
import { ACCESSIBILITY_MODES } from '../pom/accessibility/types.ts';
import { lighthouseProblem } from '../pom/lighthouse/scores.ts';
import { isPattern, parsePagePattern } from './page-pattern.ts';

/** The controls that `ui.words` can name. */
const WORDS = Object.keys({
    previous: true,
    next: true,
    finish: true,
    first: true,
    last: true,
    chooseDate: true,
    previousMonth: true,
    nextMonth: true,
    rotation: true,
    rotatingLabel: true,
} satisfies Record<keyof IUiWords, true>);

/** What a setting can be, and how a message says that. */
const KINDS = {
    accessibility: 'a boolean or an object with `failOn`, `standards`, `modes` or `known`',
    lighthouse: 'a boolean or an object with `desktop`, `mobile` or `fullReport`',
    path: 'a path',
    pages: 'the path of a file, or a pattern with one `*` in the file name, such as `tests/pages/*.page.ts`',
    switch: 'a boolean',
    screen: 'a boolean, or an object such as `{ width: 375 }` with a whole number of pixels',
    links: "a boolean, or an object such as `{ ignore: ['/old/*'] }` with paths that start with `/`",
    words: `an object such as \`{ next: 'Suivant' }\`, with a text or a pattern for any of these: ${WORDS.join(', ')}`,
} as const;

/** The settings that turn one kind of test on or off: those that can be `true`. */
export type TUiTestKind = {
    [TName in keyof IUiOptions]-?: true extends IUiOptions[TName] ? TName : never;
}[keyof IUiOptions];

/** What is known about a setting. */
interface ISetting {
    /** What it must be. */
    readonly accepts: keyof typeof KINDS;
}

/** What is known about a setting that turns a kind of test on or off. */
interface ITestSetting extends ISetting {
    /** What a new config says beside it. */
    readonly note: string;
}

/**
 * Every setting. The tests are in the order in which a new config lists them.
 *
 * @internal
 */
export const UI_SETTINGS = {
    pages: { accepts: 'pages' },
    fixtures: { accepts: 'path' },
    accessibility: { accepts: 'accessibility', note: 'the problems that axe can find' },
    lighthouse: { accepts: 'lighthouse', note: 'page scores on a computer and phone' },
    smallScreens: {
        accepts: 'screen',
        note: 'no scrolling sideways at 320 pixels wide, or `{ width: 375 }` for another width',
    },
    keyboard: { accepts: 'switch', note: 'every part can be reached with the Tab key' },
    links: {
        accepts: 'links',
        note: "links and images work, or `{ ignore: ['/old/*'] }` for paths to leave alone",
    },
    signIn: { accepts: 'switch', note: 'pages that need a sign-in stay closed without one' },
    apiData: { accepts: 'switch', note: 'what a page shows of its API, also when that fails' },
    words: { accepts: 'words' },
} as const satisfies {
    readonly [TName in keyof Required<IUiOptions>]: TName extends TUiTestKind
        ? ITestSetting
        : ISetting;
};

/**
 * Whether a value says which links to leave alone.
 *
 * @param value - The value.
 * @returns `true` for an object with only a list of paths.
 */
function isLinkOptions(value: unknown): boolean {
    if (!isRecord(value)) {
        return false;
    }
    const { ignore = [], ...others } = value;
    return (
        Object.keys(others).length === 0 &&
        Array.isArray(ignore) &&
        ignore.every((path) => typeof path === 'string' && path.startsWith('/'))
    );
}

/**
 * Whether a value says how wide a small screen is.
 *
 * @param value - The value.
 * @returns `true` for an object with only a width.
 */
function isScreenOptions(value: unknown): boolean {
    if (!isRecord(value)) {
        return false;
    }
    const { width = 1, ...others } = value;
    return Object.keys(others).length === 0 && Number.isInteger(width) && Number(width) > 0;
}

/**
 * Whether a value says what the site calls its controls.
 *
 * @param value - The value.
 * @returns `true` for an object with only known controls, each with a text or a pattern.
 */
function isWords(value: unknown): boolean {
    return (
        isRecord(value) &&
        Object.entries(value).every(
            ([name, word]) =>
                WORDS.includes(name) &&
                (word === undefined ||
                    word instanceof RegExp ||
                    (typeof word === 'string' && word.trim() !== '')),
        )
    );
}

/**
 * Whether a value describes a problem that is known.
 *
 * @param value - The value.
 * @returns `true` for an object with a rule, a reason and maybe a target.
 */
function isKnownProblem(value: unknown): boolean {
    if (!isRecord(value)) {
        return false;
    }
    const { rule, target, reason, ...others } = value;
    return (
        Object.keys(others).length === 0 &&
        typeof rule === 'string' &&
        (target === undefined || typeof target === 'string') &&
        typeof reason === 'string'
    );
}

/** Checks each setting of the accessibility tests. */
const ACCESSIBILITY_CHECKS: Readonly<
    Record<keyof IAccessibilityOptions, (value: unknown) => boolean>
> = {
    failOn: (value) =>
        ['minor', 'moderate', 'serious', 'critical', 'never'].some((impact) => impact === value),
    standards: (value) => isUnknownArray(value) && value.every((tag) => typeof tag === 'string'),
    modes: (value) =>
        isUnknownArray(value) &&
        value.every((mode) => ACCESSIBILITY_MODES.some((name) => name === mode)),
    known: (value) => isUnknownArray(value) && value.every(isKnownProblem),
};

/**
 * Whether a value has the rules, colours and exceptions that axe can check.
 *
 * @param value - The value.
 * @returns `true` for an accessibility options object.
 */
function isAccessibilityOptions(value: unknown): boolean {
    const checks: Readonly<Partial<Record<string, (value: unknown) => boolean>>> =
        ACCESSIBILITY_CHECKS;
    return (
        isRecord(value) &&
        Object.entries(value).every(
            ([name, setting]) =>
                Object.hasOwn(checks, name) &&
                (setting === undefined || checks[name]?.(setting) === true),
        )
    );
}

/**
 * Whether a value says where the page objects are.
 *
 * @param value - The value.
 * @returns `true` for the path of a file, and for a pattern that is supported.
 */
function isPages(value: unknown): boolean {
    if (typeof value !== 'string' || value === '') {
        return false;
    }
    return !isPattern(value) || parsePagePattern(value) !== undefined;
}

/** Checks the object that a setting can be instead of a boolean. */
const OBJECT_CHECKS: Readonly<Partial<Record<keyof typeof KINDS, (value: unknown) => boolean>>> = {
    accessibility: isAccessibilityOptions,
    links: isLinkOptions,
    screen: isScreenOptions,
};

/**
 * Whether a value is what a setting must be.
 *
 * @param kind - What it must be.
 * @param value - The value.
 * @returns `true` when it is.
 */
function isKind(kind: keyof typeof KINDS, value: unknown): boolean {
    if (kind === 'path') {
        return typeof value === 'string' && value !== '';
    }
    if (kind === 'pages') {
        return isPages(value);
    }
    if (kind === 'words') {
        return isWords(value);
    }
    return typeof value === 'boolean' || OBJECT_CHECKS[kind]?.(value) === true;
}

/**
 * Whether a name is one of the settings.
 *
 * @param name - The name.
 * @returns `true` for a setting.
 */
function isSetting(name: string): name is keyof typeof UI_SETTINGS {
    return Object.hasOwn(UI_SETTINGS, name);
}

/**
 * Whether a name is a setting that turns a kind of test on or off.
 *
 * @param name - The name.
 * @returns `true` for a kind of test.
 */
function isTestKind(name: string): name is TUiTestKind {
    return isSetting(name) && 'note' in UI_SETTINGS[name];
}

/**
 * Every kind of test that can be turned off.
 *
 * @internal
 */
export const UI_TEST_KINDS: readonly TUiTestKind[] = Object.keys(UI_SETTINGS).filter(isTestKind);

/**
 * Finds what is wrong with one setting.
 *
 * @param name - Its name.
 * @param value - Its value.
 * @returns The problem, or `undefined` when there is none.
 */
function problemOf(name: string, value: unknown): string | undefined {
    if (!isSetting(name)) {
        const meant = nearestMatch(name, Object.keys(UI_SETTINGS), 1);
        return `\`ui.${name}\` is not a setting.${meant === undefined ? '' : ` Did you mean \`${meant}\`?`}`;
    }
    const { accepts } = UI_SETTINGS[name];
    if (accepts === 'lighthouse' && isRecord(value)) {
        return lighthouseProblem(value, 'ui.lighthouse');
    }
    return value === undefined || isKind(accepts, value)
        ? undefined
        : `\`ui.${name}\` must be ${KINDS[accepts]}.`;
}

/**
 * Whether a value has only settings with values of the right type.
 *
 * @param value - The value.
 * @returns `true` when nothing is wrong with it.
 */
function isUiOptions(value: object): value is IUiOptions {
    return Object.entries<unknown>({ ...value }).every(
        ([name, entry]) => problemOf(name, entry) === undefined,
    );
}

/**
 * Checks the `ui` setting of a config.
 *
 * @param value - What `defineConfig` was given as `ui`. Without it, every setting has its default.
 * @param configFile - The config, for messages.
 * @returns The settings.
 * @throws An `Error` that lists everything that is wrong.
 *
 * @internal
 */
export function parseUiSettings(value: unknown, configFile: string): IUiOptions {
    if (value === undefined) {
        return {};
    }
    if (!isRecord(value)) {
        throw new Error(`\`ui\` in ${configFile} must be an object, such as \`ui: {}\`.`);
    }
    if (isUiOptions(value)) {
        return value;
    }
    const problems = Object.entries(value).flatMap(([name, entry]) => problemOf(name, entry) ?? []);
    throw new Error(
        `Invalid settings in ${configFile}:\n${problems.map((p) => `  ${p}`).join('\n')}`,
    );
}

/**
 * Copies the UI options into Playwright's fixtures. A project can override them through `use`.
 *
 * @typeParam TTest - The test-scoped options.
 * @typeParam TWorker - The worker-scoped options.
 * @param config - The merged Playwright configuration.
 * @param ui - The merged UI options.
 * @returns The configuration with those fixture options.
 * @throws An `Error` for settings with an invalid shape.
 *
 * @internal
 */
export function withUiOptions<TTest, TWorker>(
    config: PlaywrightTestConfig<TTest, TWorker>,
    ui: IUiOptions | undefined,
): PlaywrightTestConfig<TTest, TWorker> {
    const { accessibility, lighthouse } = parseUiSettings(ui, 'the Playwright config');
    const check = (use: unknown, path: string): void => {
        if (!isRecord(use) || use['lighthouseOptions'] === undefined) {
            return;
        }
        const source = `${path}.lighthouseOptions`;
        const problem = lighthouseProblem(
            use['lighthouseOptions'],
            source,
            path === 'use' ? 'ui.lighthouse' : source,
        );
        if (problem !== undefined) {
            throw new Error(problem);
        }
    };
    check(config.use, 'use');
    for (const project of config.projects ?? []) {
        check(project.use, `project "${project.name ?? ''}" use`);
    }
    if (typeof accessibility !== 'object' && typeof lighthouse !== 'object') {
        return config;
    }
    return {
        ...config,
        use: Object.assign(
            {},
            config.use,
            typeof accessibility === 'object' ? { accessibilityOptions: accessibility } : {},
            typeof lighthouse === 'object' ? { lighthouseOptions: lighthouse } : {},
        ),
    };
}
