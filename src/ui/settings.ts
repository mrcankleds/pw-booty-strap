// Checks the `ui` setting. By hand and not with Zod, which projects with only page objects do not have.

import type { IUiOptions } from '../define-config.ts';
import { isRecord } from '../lib/is-record.ts';
import { nearestMatch } from '../lib/nearest-match.ts';

/** What a setting can be, and how a message says that. */
const KINDS = {
    path: 'a path',
    switch: 'a boolean',
    links: "a boolean, or an object such as `{ ignore: ['/old/*'] }` with paths that start with `/`",
} as const;

/** The settings, each with what it must be. */
const TYPES = {
    pages: 'path',
    fixtures: 'path',
    accessibility: 'switch',
    lighthouse: 'switch',
    smallScreens: 'switch',
    links: 'links',
    signIn: 'switch',
    apiData: 'switch',
} as const satisfies Record<keyof IUiOptions, keyof typeof KINDS>;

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
    return typeof value === 'boolean' || (kind === 'links' && isLinkOptions(value));
}

/**
 * Whether a name is one of the settings.
 *
 * @param name - The name.
 * @returns `true` for a setting.
 */
function isSetting(name: string): name is keyof typeof TYPES {
    return Object.hasOwn(TYPES, name);
}

/**
 * Finds what is wrong with one setting.
 *
 * @param name - Its name.
 * @param value - Its value.
 * @returns The problem, or `undefined` when there is none.
 */
function problemOf(name: string, value: unknown): string | undefined {
    if (!isSetting(name)) {
        const meant = nearestMatch(name, Object.keys(TYPES), 1);
        return `\`ui.${name}\` is not a setting.${meant === undefined ? '' : ` Did you mean \`${meant}\`?`}`;
    }
    const kind = TYPES[name];
    return value === undefined || isKind(kind, value)
        ? undefined
        : `\`ui.${name}\` must be ${KINDS[kind]}.`;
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
