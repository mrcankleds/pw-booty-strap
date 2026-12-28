// Checks the `ui` setting. By hand and not with Zod, which projects with only page objects do not have.

import type { IUiOptions } from '../define-config.ts';
import { isRecord } from '../lib/is-record.ts';
import { nearestMatch } from '../lib/nearest-match.ts';

/** The settings, each with the type that it must have. */
const TYPES = {
    pages: 'string',
    fixtures: 'string',
    accessibility: 'boolean',
    lighthouse: 'boolean',
    smallScreens: 'boolean',
    apiData: 'boolean',
} as const satisfies Record<keyof IUiOptions, 'boolean' | 'string'>;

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
    const type = TYPES[name];
    return value === undefined || (typeof value === type && value !== '')
        ? undefined
        : `\`ui.${name}\` must be a ${type === 'string' ? 'path' : 'boolean'}.`;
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
