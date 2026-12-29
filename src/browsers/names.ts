import type { devices, PlaywrightWorkerOptions } from '@playwright/test';
import { createRequire } from 'node:module';
import { nearestMatch } from '../lib/values/index.ts';

/** A browser engine named by Playwright. */
type TEngine = PlaywrightWorkerOptions['browserName'];

/** Removes the fallback string index from Playwright's list of devices. */
type TDevice = keyof {
    [TName in keyof typeof devices as string extends TName ? never : TName]: unknown;
};

/** The bundled desktop profiles used for the three browser engines. */
const DESKTOP = {
    chromium: 'Desktop Chrome',
    firefox: 'Desktop Firefox',
    webkit: 'Desktop Safari',
} as const satisfies Record<TEngine, TDevice>;

/** A bundled engine, an installed Chrome or Edge channel, or a Playwright device. @public */
export type TBrowser =
    | PlaywrightWorkerOptions['browserName']
    | 'chrome'
    | 'msedge'
    | keyof {
          [TName in keyof typeof devices as string extends TName ? never : TName]: unknown;
      };

/** The names that need no list of devices. */
const BUILT_IN: readonly string[] = [...Object.keys(DESKTOP), 'chrome', 'msedge'];

/**
 * Reads Playwright's devices when a name needs them. The CLI also starts without Playwright, which
 * `yarn dlx` does not install.
 *
 * @returns The devices of the installed Playwright.
 */
function playwrightDevices(): typeof devices {
    const playwright = createRequire(import.meta.url)('@playwright/test') as {
        readonly devices: typeof devices;
    };
    return playwright.devices;
}

/**
 * Lists the devices that can be named.
 *
 * @returns Their names, or none when Playwright is not installed.
 */
function deviceNames(): readonly string[] {
    try {
        return Object.keys(playwrightDevices());
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && error.code === 'MODULE_NOT_FOUND') {
            return [];
        }
        throw error;
    }
}

/**
 * Checks a browser or device name.
 *
 * @param name - The name.
 * @returns Whether the installed Playwright recognizes it or it names a supported channel.
 * @internal
 */
export function isBrowser(name: string): name is TBrowser {
    return BUILT_IN.includes(name) || deviceNames().includes(name);
}

/**
 * Checks a list supplied by configuration or the CLI.
 *
 * @param value - The list to validate.
 * @param setting - Where it is set, for an error message.
 * @returns The names in selection order, with duplicates removed.
 * @internal
 */
export function browserList(value: unknown, setting: string): TBrowser[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new Error(`${setting} must be a non-empty list of browsers or Playwright devices.`);
    }
    return [
        ...new Set(
            Array.from(value, (name: unknown) => {
                if (typeof name !== 'string' || !isBrowser(name)) {
                    throw new Error(
                        unknownBrowser(typeof name === 'string' ? name : '[invalid name]', setting),
                    );
                }
                return name;
            }),
        ),
    ];
}

/**
 * Describes a browser selection mistake.
 *
 * @param name - The unrecognized name.
 * @param setting - Where the user entered it.
 * @param lists - The list names they can use there.
 * @returns An error message and a suggestion when one is close.
 * @internal
 */
export function unknownBrowser(
    name: string,
    setting: string,
    lists: readonly string[] = [],
): string {
    const similar = nearestMatch(name, [...lists, ...BUILT_IN, ...deviceNames()], 2);
    const available = lists.length === 0 ? '' : ` Lists: ${lists.join(', ')}.`;
    const suggestion = similar === undefined ? '' : ` Did you mean "${similar}"?`;
    return `Unknown browser "${name}" in ${setting}. Choose chromium, firefox, webkit, chrome, msedge or a Playwright device.${available}${suggestion}`;
}

/** Playwright device options and the engine and channel to launch. */
interface IBrowserUse extends Omit<(typeof devices)['Desktop Chrome'], 'defaultBrowserType'> {
    /** The engine launched by Playwright Test. */
    readonly browserName: TEngine;
    /** An installed browser distribution, when requested. */
    readonly channel?: 'chrome' | 'msedge';
}

/**
 * Checks for an engine, which needs no device to be looked up.
 *
 * @param name - The engine, channel, or device.
 * @returns Whether it is an engine.
 */
function isEngine(name: TBrowser): name is TEngine {
    return name in DESKTOP;
}

/**
 * Creates the Playwright options for a browser or device.
 *
 * @param name - The engine, channel, or device.
 * @returns The device profile with the explicit browser and channel.
 * @internal
 */
export function browserUse(name: TBrowser): IBrowserUse {
    const devices = playwrightDevices();
    if (name === 'chrome' || name === 'msedge') {
        const { defaultBrowserType: browserName, ...profile } = devices[DESKTOP.chromium];
        return { ...profile, browserName, channel: name };
    }
    const { defaultBrowserType: browserName, ...profile } =
        devices[isEngine(name) ? DESKTOP[name] : name];
    return { ...profile, browserName };
}

/**
 * Resolves the browser installation that a selection needs.
 *
 * @param name - The engine, channel, or device.
 * @returns The name used by Playwright's install command.
 * @internal
 */
export function installBrowser(name: TBrowser): TEngine | 'chrome' | 'msedge' {
    return name === 'chrome' || name === 'msedge' || isEngine(name)
        ? name
        : browserUse(name).browserName;
}
