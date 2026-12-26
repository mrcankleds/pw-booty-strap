// How the running tests learn what the config says about changes that clean-up cannot undo.

import { isRecord } from './is-record.ts';

/**
 * Where the settings are kept while a process runs. A registered symbol, because the config file may
 * load another copy of this package than the tests.
 */
const SETTINGS_KEY = Symbol.for('pw-booty-strap.permanent-changes');

/**
 * Keeps the settings of the config for the tests of this process. Every test worker loads the config
 * file, so a changed config applies to the next run without generating again.
 *
 * @param settings - `api` and `apiOptions`, not validated yet.
 *
 * @internal
 */
export function keepPermanentSettings(settings: object): void {
    Reflect.set(globalThis, SETTINGS_KEY, settings);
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
    const settings: unknown = Reflect.get(globalThis, SETTINGS_KEY);
    const { api, apiOptions } = isRecord(settings) ? settings : {};
    const entry = isRecord(api) ? api[slug] : undefined;
    const own = isRecord(entry) ? entry['allowPermanent'] : undefined;
    const shared = isRecord(apiOptions) ? apiOptions['allowPermanent'] : undefined;
    return (own ?? shared) === true;
}
