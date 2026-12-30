// How the running tests learn what the config says about them.

import type { IRefusalStatuses, IUiWords, TUiWord } from '../../define-config.ts';
import type { ILighthouseOptions } from '../../pom/lighthouse/index.ts';
import { isRecord, isUnknownArray } from '../values/index.ts';
import { SMALL_SCREEN_WIDTH } from './ui-files.ts';

/**
 * Where the settings are kept while a process runs. A registered symbol, because the config file may
 * load another copy of this package than the tests.
 */
const SETTINGS_KEY = Symbol.for('pw-booty-strap.running-settings');

/**
 * Keeps the settings of the config for the tests of this process. Every test worker loads the config
 * file, so a changed config applies to the next run.
 *
 * @param settings - `api` and `apiOptions`, not validated yet, and the `lighthouseOptions` of each
 *   project that runs Lighthouse tests.
 *
 * @internal
 */
export function keepRunningSettings(settings: object): void {
    Reflect.set(globalThis, SETTINGS_KEY, settings);
}

/**
 * Reads a setting that an API can have for itself.
 *
 * @param settings - `api` and `apiOptions`.
 * @param slug - The API's slug.
 * @param name - The setting.
 * @returns What the API says, and what `apiOptions` says.
 */
function settingOf(
    settings: unknown,
    slug: string,
    name: string,
): { readonly own: unknown; readonly shared: unknown } {
    const { api, apiOptions } = isRecord(settings) ? settings : {};
    const entry = isRecord(api) ? api[slug] : undefined;
    return {
        own: isRecord(entry) ? entry[name] : undefined,
        shared: isRecord(apiOptions) ? apiOptions[name] : undefined,
    };
}

/**
 * Whether the config lets the generated tests of an API make changes that clean-up cannot undo.
 *
 * @param slug - The API's slug.
 * @returns What the API says, or else what `apiOptions` says. Only `true` allows it.
 *
 * @internal
 */
export function allowsPermanent(slug: string): boolean {
    const { own, shared } = settingOf(
        Reflect.get(globalThis, SETTINGS_KEY),
        slug,
        'allowPermanent',
    );
    return (own ?? shared) === true;
}

/**
 * Reads which statuses count as a refusal in an API.
 *
 * @param slug - The API's slug.
 * @param settings - `api` and `apiOptions`. Without them, those that the running tests have.
 * @returns The statuses of each kind of refusal that has a setting: what the API says, or else what
 *   `apiOptions` says.
 *
 * @internal
 */
export function refusalStatuses(
    slug: string,
    settings: unknown = Reflect.get(globalThis, SETTINGS_KEY),
): IRefusalStatuses {
    const { own, shared } = settingOf(settings, slug, 'refusals');
    const statusesOf = (kind: keyof IRefusalStatuses): readonly number[] | undefined => {
        const given =
            (isRecord(own) ? own[kind] : undefined) ??
            (isRecord(shared) ? shared[kind] : undefined);
        return Array.isArray(given) ? [...new Set(given.map(Number))] : undefined;
    };
    return {
        brokenValues: statusesOf('brokenValues'),
        noSignIn: statusesOf('noSignIn'),
        unknownId: statusesOf('unknownId'),
    };
}

/**
 * Reads how the projects of the config set up Lighthouse. Unlike the option itself, this is known before
 * a test runs, when its title is made.
 *
 * @returns The `lighthouseOptions` of each project that runs Lighthouse tests. None when the config was
 *   not made with this package's `defineConfig`.
 *
 * @internal
 */
export function lighthouseSettings(): readonly ILighthouseOptions[] {
    const settings: unknown = Reflect.get(globalThis, SETTINGS_KEY);
    const { lighthouseOptions } = isRecord(settings) ? settings : {};
    // The compiler checks the values in the config, and the check itself refuses what is no score.
    const isOptions = (value: unknown): value is ILighthouseOptions => isRecord(value);
    return isUnknownArray(lighthouseOptions) ? lighthouseOptions.filter(isOptions) : [];
}

/**
 * Reads a setting of `ui` in the running config that holds options.
 *
 * @param name - Which setting.
 * @returns The options, or `undefined` if none are set.
 */
function uiOptions(name: 'smallScreens' | 'links' | 'words'): Record<string, unknown> | undefined {
    const settings: unknown = Reflect.get(globalThis, SETTINGS_KEY);
    const { ui } = isRecord(settings) ? settings : {};
    const options = isRecord(ui) ? ui[name] : undefined;
    return isRecord(options) ? options : undefined;
}

/**
 * Reads the width of a small screen, in CSS pixels.
 *
 * @returns The width from the running config or the WCAG default.
 *
 * @internal
 */
export function smallScreenWidth(): number {
    const width = uiOptions('smallScreens')?.['width'];
    return typeof width === 'number' ? width : SMALL_SCREEN_WIDTH;
}

/**
 * Reads the paths the generated link tests should skip.
 *
 * @returns The paths from the running config.
 *
 * @internal
 */
export function ignoredUiLinks(): readonly string[] {
    const ignore = uiOptions('links')?.['ignore'];
    return isUnknownArray(ignore) ? ignore.filter((path) => typeof path === 'string') : [];
}

/**
 * Reads what the site calls a control, for sites that are not in English.
 *
 * @param name - The control, as `ui.words` names it.
 * @param english - What it is called when the config does not say.
 * @returns The word: an exact name, or a pattern.
 *
 * @internal
 */
export function uiWord(name: keyof IUiWords, english: TUiWord): TUiWord {
    const word = uiOptions('words')?.[name];
    return typeof word === 'string' || word instanceof RegExp ? word : english;
}
