import { AsyncLocalStorage } from 'node:async_hooks';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMissingPathError } from '../lib/files/index.ts';
import { isRecord } from '../lib/values/index.ts';
import { browserList, isBrowser, unknownBrowser, type TBrowser } from '../browsers/names.ts';
import { PAGE_READING_ENV } from '../lib/settings/ui-files.ts';

/** One or more lists of browsers. The default is used when BROWSERS is unset. @public */
export type TBrowserLists = Readonly<Record<string, readonly TBrowser[]>> & {
    /** The browser selection for a run without BROWSERS, and for generate-ui. */
    readonly default: readonly TBrowser[];
};

/** The defaults for test environment variables. @public */
export interface IEnvDefaults {
    /** Selects the browsers for this run, or names the lists the user can select. */
    readonly BROWSERS?: readonly TBrowser[] | TBrowserLists;
    /** A setting read as a string. */
    readonly [name: string]: string | readonly TBrowser[] | TBrowserLists | undefined;
}

/** Which environment file to load. @public */
export interface IEnvOptions {
    /** An absolute path or a path relative to the working directory. Defaults to .env. */
    readonly file?: string | URL | false;
}

/** Test environment values with the same names as the provided defaults. @public */
export type TDefinedEnv<TDefaults extends IEnvDefaults> = {
    readonly [TName in keyof TDefaults]: TName extends 'BROWSERS' ? readonly TBrowser[] : string;
};

/** The config may load a second installed copy of the toolkit. Both copies share this key. */
const GENERATION_KEY = Symbol.for('pw-booty-strap.default-browsers');

/**
 * Shares the context between this CLI and the toolkit imported by the project's config.
 *
 * @returns The environment context for the current process.
 */
function generationContext(): AsyncLocalStorage<unknown> {
    const current: unknown = Reflect.get(globalThis, GENERATION_KEY);
    if (current instanceof AsyncLocalStorage) {
        return current;
    }
    const created = new AsyncLocalStorage<unknown>();
    Reflect.set(globalThis, GENERATION_KEY, created);
    return created;
}

/**
 * Runs config discovery with the default browser selection, like the page reader subprocess.
 *
 * @typeParam TResult - The result of reading the config.
 * @param read - The operation that loads the config.
 * @returns The result of the operation.
 * @internal
 */
export function withDefaultBrowsers<TResult>(read: () => TResult): TResult {
    return generationContext().run(true, read);
}

/**
 * Loads the requested file into the environment if it exists.
 *
 * @param file - The file, or false to leave the environment as it is.
 */
function loadFile(file: NonNullable<IEnvOptions['file']>): void {
    if (file === false) {
        return;
    }
    try {
        process.loadEnvFile(typeof file === 'string' ? resolve(file) : fileURLToPath(file));
    } catch (error: unknown) {
        if (!isMissingPathError(error)) {
            throw error;
        }
    }
}

/**
 * Reads a variable. A blank one counts as unset, such as `BASE_URL=` or an undefined CI variable.
 *
 * @param name - The variable.
 * @returns Its value, or `undefined` when it is unset or blank.
 */
function setValue(name: string): string | undefined {
    const value = process.env[name];
    return value?.trim() === '' ? undefined : value;
}

/**
 * Validates the project's browser lists.
 *
 * @param value - The configured lists, or the default list alone.
 * @returns The validated lists.
 */
function browserLists(value: unknown): ReadonlyMap<string, readonly TBrowser[]> {
    const lists = new Map<string, readonly TBrowser[]>();
    const entries = isRecord(value) ? Object.entries(value) : ([['default', value]] as const);
    for (const [name, list] of entries) {
        if (isBrowser(name) || name.includes(',') || name.trim() !== name || name === '') {
            throw new Error(
                `Invalid BROWSERS list name "${name}". Choose a distinct name that is not a browser or device.`,
            );
        }
        lists.set(name, browserList(list, `BROWSERS.${name}`));
    }
    return lists;
}

/**
 * Resolves the browser selection for this run.
 *
 * @param value - The project's browser lists.
 * @returns The selected browsers, with duplicates removed.
 */
function selectBrowsers(value: unknown): readonly TBrowser[] {
    const lists = browserLists(value);
    const defaults = lists.get('default');
    if (defaults === undefined) {
        throw new Error('BROWSERS must declare a default list.');
    }
    const wanted = setValue('BROWSERS');
    if (
        wanted === undefined ||
        generationContext().getStore() === true ||
        process.env[PAGE_READING_ENV] !== undefined
    ) {
        return defaults;
    }
    return [
        ...new Set(
            wanted.split(',').flatMap((entry) => {
                const name = entry.trim();
                const list = lists.get(name);
                if (list !== undefined) {
                    return list;
                }
                if (!isBrowser(name)) {
                    throw new Error(unknownBrowser(name, 'BROWSERS', [...lists.keys()]));
                }
                return [name];
            }),
        ),
    ];
}

/**
 * Loads settings from an optional environment file and supplies typed defaults. Existing process
 * values, such as CI variables, take precedence, and blank ones count as unset. Read credentials lazily with auth's `env()`.
 *
 * @typeParam TDefaults - The names of the project's settings.
 * @param defaults - String defaults and, optionally, named browser lists.
 * @param options - The file to load, or `{ file: false }` to use only the process environment.
 * @returns The resolved values under the names provided.
 * @public
 */
export function defineEnv<TDefaults extends IEnvDefaults>(
    defaults: TDefaults & Readonly<Record<Exclude<keyof TDefaults, 'BROWSERS'>, string>>,
    options: IEnvOptions = {},
): TDefinedEnv<TDefaults> {
    loadFile(options.file ?? '.env');
    const values = Object.entries(defaults).map(([name, fallback]) => {
        if (name === 'BROWSERS') {
            return [name, selectBrowsers(fallback)];
        }
        if (typeof fallback !== 'string') {
            throw new TypeError(`The default for ${name} must be a string.`);
        }
        return [name, setValue(name) ?? fallback];
    });
    // The entries preserve the provided keys and normalize their values above.
    return Object.fromEntries(values) as TDefinedEnv<TDefaults>;
}
