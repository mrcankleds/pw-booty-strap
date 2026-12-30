// Keeps `sessionStorage` in a storage state. Playwright leaves it out, so it travels as one more
// entry of the origin's `localStorage`, which every version of Playwright saves and puts back.

import type { BrowserContext } from '@playwright/test';
import { isRecord } from './values/index.ts';

/** The name of the entry, in `localStorage` for the values and in `sessionStorage` as a mark. */
const ENTRY = 'pw-booty-strap:session';

/** Reads the values of a page, as text, because this project is checked without DOM types. */
const READ = `(() => {
    try {
        return { origin: location.origin, values: JSON.stringify({ ...sessionStorage }) };
    } catch {
        return undefined;
    }
})()`;

/**
 * Puts the saved values back when a tab opens the site for the first time.
 *
 * @remarks
 * It holds none of the values, because Playwright writes scripts into its traces. The mark is set
 * again when a page is left: a site that clears `sessionStorage` to sign out then stays signed out.
 *
 * @internal
 */
export const RESTORE_SESSION = `(() => {
    try {
        const saved = localStorage.getItem('${ENTRY}');
        if (saved === null) {
            return;
        }
        const mark = () => sessionStorage.setItem('${ENTRY}', 'restored');
        if (sessionStorage.getItem('${ENTRY}') === null) {
            for (const [name, value] of Object.entries(JSON.parse(saved))) {
                sessionStorage.setItem(name, value);
            }
        }
        mark();
        addEventListener('pagehide', mark);
    } catch {
        // A page without an origin of its own has no storage.
    }
})()`;

/** What a browser remembers of a visitor. */
type TStorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

/**
 * Reads the `sessionStorage` of every open page.
 *
 * @param context - The browser context.
 * @returns The values as JSON text, by origin. Origins without values are left out.
 *
 * @internal
 */
export async function readSessions(context: BrowserContext): Promise<ReadonlyMap<string, string>> {
    const sessions = new Map<string, string>();
    for (const page of context.pages()) {
        const found: unknown = await page.evaluate(READ);
        if (!isRecord(found)) {
            continue;
        }
        const { origin, values } = found;
        if (typeof origin === 'string' && typeof values === 'string' && values !== '{}') {
            sessions.set(origin, values);
        }
    }
    return sessions;
}

/**
 * Adds saved `sessionStorage` values to a storage state. {@link RESTORE_SESSION} puts them back.
 *
 * @typeParam TState - The type of the state.
 * @param state - What Playwright saved.
 * @param sessions - The values that {@link readSessions} found.
 * @returns The state with one more entry for each origin that has values.
 *
 * @internal
 */
export function withSessions<TState extends TStorageState>(
    state: TState,
    sessions: ReadonlyMap<string, string>,
): TState {
    const missing = [...sessions.keys()]
        .filter((name) => !state.origins.some(({ origin }) => origin === name))
        .map((origin) => ({ origin, localStorage: [] }));
    const origins = [...state.origins, ...missing].map((entry) => {
        const value = sessions.get(entry.origin);
        return value === undefined
            ? entry
            : { ...entry, localStorage: [...entry.localStorage, { name: ENTRY, value }] };
    });
    return { ...state, origins };
}
