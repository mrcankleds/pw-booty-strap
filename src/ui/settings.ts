// The one list of what `ui` can hold: it checks a config, and new projects start with what it says.
// By hand and not with Zod, which projects with only page objects do not have.
//
// To add a kind of test, add it to `IUiOptions` and here. It is then on by default, checked, completed
// by editors and part of new configs. `emit-page-tests.ts` writes the test itself.

import type { IUiOptions } from '../define-config.ts';
import { isRecord } from '../lib/is-record.ts';
import { nearestMatch } from '../lib/nearest-match.ts';

/** What a setting can be, and how a message says that. */
const KINDS = {
    path: 'a path',
    switch: 'a boolean',
    screen: 'a boolean, or an object such as `{ width: 375 }` with a whole number of pixels',
    links: "a boolean, or an object such as `{ ignore: ['/old/*'] }` with paths that start with `/`",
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
    pages: { accepts: 'path' },
    fixtures: { accepts: 'path' },
    accessibility: { accepts: 'switch', note: 'the problems that axe can find' },
    lighthouse: { accepts: 'switch', note: 'the scores in `lighthouseOptions`' },
    smallScreens: {
        accepts: 'screen',
        note: 'no scrolling sideways at 320 pixels wide, or `{ width: 375 }` for another width',
    },
    links: {
        accepts: 'links',
        note: "links and images work, or `{ ignore: ['/old/*'] }` for paths to leave alone",
    },
    signIn: { accepts: 'switch', note: 'pages that need a sign-in stay closed without one' },
    apiData: { accepts: 'switch', note: 'what a page shows of its API, also when that fails' },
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
    return (
        typeof value === 'boolean' ||
        (kind === 'links' && isLinkOptions(value)) ||
        (kind === 'screen' && isScreenOptions(value))
    );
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
