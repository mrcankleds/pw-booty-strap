// Finds the project's `playwright.config.ts` and reads the settings that `defineConfig` keeps on
// it, for the commands of this package.

import { withDefaultBrowsers } from '../env/define-env.ts';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
    DEFAULT_API_OUTPUT,
    API_SETTINGS_KEY,
    PLAYWRIGHT_CONFIG_NAMES,
    UI_SETTINGS_KEY,
} from '../lib/settings/index.ts';
import { isRecord } from '../lib/values/index.ts';
import { MINIMUM_NODE_PARTS, MINIMUM_NODE_VERSION } from '../lib/process/index.ts';
import { importConfig } from './import-config.ts';

/** How to add an API, for messages about a config that has none. */
const HOW_TO_CONFIGURE =
    "Import `defineConfig` from 'pw-booty-strap' and list your APIs under `api`, such as " +
    "`api: { shop: { schema: 'docs/api-schema/shop.yaml' } }`.";

/**
 * Finds the config file to load when `--config` is not given.
 *
 * @param cwd - The project root.
 * @returns The first name that Playwright would load and that exists, or `playwright.config.ts`
 * when there is none.
 *
 * @internal
 */
export function findConfigFile(cwd: string): string {
    return (
        PLAYWRIGHT_CONFIG_NAMES.find((name) => existsSync(resolve(cwd, name))) ??
        PLAYWRIGHT_CONFIG_NAMES[0]
    );
}

/** What Node says about code that Playwright accepts and Node does not, and how to change it. */
const LOADING_HINTS: readonly (readonly [pattern: RegExp, hint: string])[] = [
    [/does not provide an export named/u, 'If that is a type, import it with `import type`.'],
    [
        /Cannot find (?:package|module)/u,
        'If that is a path alias from tsconfig.json, use a relative path here instead.',
    ],
    [
        /is not supported in strip-only mode/u,
        'Use a plain object or constant here instead of an enum, a namespace or a parameter property.',
    ],
];

/**
 * Explains why a config, or another file of the project, did not load.
 *
 * @param path - The file's path.
 * @param error - What loading it threw.
 * @returns The message, with a suggestion when the cause is a known one.
 */
function loadingMessage(path: string, error: unknown): string {
    const reason = error instanceof Error ? error.message : String(error);
    const hint = LOADING_HINTS.find(([pattern]) => pattern.test(reason))?.[1];
    return `Could not load ${path}: ${reason}${hint === undefined ? '' : `\n${hint} This command loads the file with Node, which allows less than Playwright does.`}`;
}

/**
 * Checks that the current runtime can run the generator.
 *
 * @param versions - The runtime versions, as in `process.versions`.
 * @throws An `Error` that names the problem when Node is too old.
 *
 * @public
 */
export function assertGenerationRuntime(
    versions: Readonly<Record<string, string | undefined>> = process.versions,
): void {
    // Bun runs TypeScript itself, and the Node version that it reports is only an emulated one.
    if (versions['bun'] !== undefined) {
        return;
    }
    const [major = 0, minor = 0] = (versions['node'] ?? '').split('.').map(Number);
    const [wantMajor, wantMinor] = MINIMUM_NODE_PARTS;
    if (major < wantMajor || (major === wantMajor && minor < wantMinor)) {
        throw new Error(
            `This command needs Node ${MINIMUM_NODE_VERSION} or newer, but this is Node ${versions['node'] ?? 'unknown'}.`,
        );
    }
}

/**
 * What a Playwright config says about the APIs.
 *
 * @internal
 */
export interface ILoadedSettings {
    /** What `defineConfig` was given as `api` and `apiOptions`, not validated yet. */
    readonly settings: unknown;
    /** The absolute folder of the tests, or `undefined` when the config names none. */
    readonly testDir: string | undefined;
}

/**
 * Finds the folder that Playwright looks for tests in.
 *
 * @param config - The config.
 * @param folder - The folder of the config file, which `testDir` is relative to.
 * @returns The folder of the whole config, or else that of the first project that has one.
 */
function testDirOf(config: Readonly<Record<string, unknown>>, folder: string): string | undefined {
    const { projects } = config;
    const entries: readonly unknown[] = Array.isArray(projects) ? projects : [];
    const testDir = [config, ...entries]
        .map((entry: unknown) => (isRecord(entry) ? entry['testDir'] : undefined))
        .find((value) => typeof value === 'string');
    return testDir === undefined ? undefined : resolve(folder, testDir);
}

/**
 * Imports a TypeScript or JavaScript file of the project.
 *
 * @param path - Its absolute path.
 * @returns The module.
 * @throws An `Error` with a suggestion, when Node cannot load the file.
 *
 * @internal
 */
export async function importProjectFile(path: string): Promise<unknown> {
    try {
        return await importConfig(pathToFileURL(path).href);
    } catch (error: unknown) {
        throw new Error(loadingMessage(path, error), { cause: error });
    }
}

/**
 * Loads a Playwright config.
 *
 * @param path - Its absolute path.
 * @returns The config.
 * @throws An `Error` when the file is missing, cannot be imported or has no default export.
 */
async function loadConfig(path: string): Promise<Readonly<Record<string, unknown>>> {
    if (!existsSync(path)) {
        throw new Error(
            `Config file not found: ${path}. Run this in the folder that holds your playwright.config.ts, or pass --config <path>.`,
        );
    }
    const loaded = await importProjectFile(path);
    const exported = isRecord(loaded) ? loaded['default'] : undefined;
    // Compiled CommonJS has the ES module's default export one level down.
    const config = isRecord(exported) && 'default' in exported ? exported['default'] : exported;
    if (!isRecord(config)) {
        throw new Error(`${path} must have a default export, such as defineConfig({ ... }).`);
    }
    return config;
}

/**
 * Loads a Playwright config and returns the folder of its tests.
 *
 * @param path - The config's absolute path.
 * @returns The absolute folder. Like Playwright, it uses the config's own when none is set.
 * @throws An `Error` when the config cannot be loaded.
 *
 * @internal
 */
export async function loadTestDir(path: string): Promise<string> {
    // Both `add` readers share one import, so it has to use the default browsers from the start.
    const config = await withDefaultBrowsers(async () => loadConfig(path));
    return testDirOf(config, dirname(path)) ?? dirname(path);
}

/**
 * Loads a Playwright config and returns its API settings.
 *
 * @param file - The config path, relative to `cwd` unless absolute.
 * @param cwd - The project root.
 * @returns The API settings and the folder of the tests.
 * @throws An `Error` when the config cannot be loaded or has no `api`.
 *
 * @internal
 */
export async function loadApiSettings(file: string, cwd: string): Promise<ILoadedSettings> {
    const path = resolve(cwd, file);
    const config = await withDefaultBrowsers(async () => loadConfig(path));
    const settings: unknown = Reflect.get(config, API_SETTINGS_KEY);
    if (isRecord(settings) && settings['api'] !== undefined) {
        return { settings, testDir: testDirOf(config, dirname(path)) };
    }
    throw new Error(
        'api' in config
            ? `${path} has \`api\`, but not through this package's \`defineConfig\`. Import it from 'pw-booty-strap', not from '@playwright/test'.`
            : `${path} has no \`api\`. ${HOW_TO_CONFIGURE}`,
    );
}

/**
 * What a build server has to know about a Playwright config.
 *
 * @internal
 */
export interface ILoadedRunSettings {
    /** The names that Playwright's install command takes, each once. */
    readonly browsers: readonly string[];
    /** The absolute folder of the HTML report, or `undefined` when the config writes none. */
    readonly report: string | undefined;
    /** Whether the config lists APIs. */
    readonly hasApis: boolean;
}

/**
 * Finds the browser that a project of a Playwright config starts.
 *
 * @param use - Its `use`, on top of that of the whole config.
 * @returns The name for Playwright's install command. Playwright itself starts Chromium by default.
 */
function browserOf(use: Readonly<Record<string, unknown>>): string {
    const names = [use['channel'], use['browserName'], use['defaultBrowserType']];
    return names.find((name) => typeof name === 'string') ?? 'chromium';
}

/**
 * Finds the folder of the HTML report.
 *
 * @param reporter - The `reporter` of a config: a name, or a list of names with their options.
 * @returns The folder as the config has it, or `undefined` without that reporter.
 */
function reportFolder(reporter: unknown): string | undefined {
    const entries: readonly unknown[] = Array.isArray(reporter) ? reporter : [[reporter]];
    const html = entries.find(
        (entry): entry is readonly unknown[] => Array.isArray(entry) && entry[0] === 'html',
    );
    if (html === undefined) {
        return undefined;
    }
    const folder = isRecord(html[1]) ? html[1]['outputFolder'] : undefined;
    return typeof folder === 'string' ? folder : 'playwright-report';
}

/**
 * Loads a Playwright config and returns what a build server needs to run it.
 *
 * @param path - The config's absolute path.
 * @returns The browsers, the report and whether there are APIs.
 * @throws An `Error` when the config cannot be loaded.
 *
 * @internal
 */
export async function loadRunSettings(path: string): Promise<ILoadedRunSettings> {
    const config = await withDefaultBrowsers(async () => loadConfig(path));
    const settings: unknown = Reflect.get(config, API_SETTINGS_KEY);
    const apis = isRecord(settings) ? settings['api'] : undefined;
    const hasApis = isRecord(apis) && Object.keys(apis).length > 0;
    const listed: readonly unknown[] = Array.isArray(config['projects']) ? config['projects'] : [];
    const projects = listed
        .filter(isRecord)
        // `defineConfig` adds this one for API tests, which open no browser.
        .filter(({ name, use }) => !(hasApis && name === 'api' && use === undefined));
    const shared = isRecord(config['use']) ? config['use'] : {};
    const browsers = (projects.length === 0 ? [{}] : projects).map((project) =>
        browserOf({ ...shared, ...(isRecord(project['use']) ? project['use'] : {}) }),
    );
    const report = reportFolder(config['reporter']);
    return {
        browsers: [...new Set(browsers)],
        report: report === undefined ? undefined : resolve(dirname(path), report),
        hasApis,
    };
}

/**
 * What a Playwright config says about the page objects, and about the APIs that they use.
 *
 * @internal
 */
export interface ILoadedUiSettings {
    /** What `defineConfig` was given as `ui`, not validated yet. */
    readonly ui: unknown;
    /** The names of the APIs. */
    readonly apis: readonly string[];
    /** The folder of the generated clients, relative to the project root. */
    readonly apiOutput: string;
    /** The absolute folder of the tests. */
    readonly testDir: string;
}

/**
 * Checks that a config was made with this package's `defineConfig`.
 *
 * @param path - The config's absolute path.
 * @param config - The config.
 * @throws An `Error` when it was not.
 */
function assertOwnConfig(path: string, config: Readonly<Record<string, unknown>>): void {
    if (!(UI_SETTINGS_KEY in config)) {
        throw new Error(
            `${path} does not use this package's \`defineConfig\`. Import it from 'pw-booty-strap', not from '@playwright/test'.`,
        );
    }
}

/**
 * Finds out which parts of a project can be generated.
 *
 * @param file - The config path, relative to `cwd` unless absolute.
 * @param cwd - The project root.
 * @returns Whether the config lists APIs, and whether it has `ui`.
 * @throws An `Error` when the config cannot be loaded, was not made with `defineConfig` of this
 *   package, or has neither.
 *
 * @internal
 */
export async function loadUsedParts(
    file: string,
    cwd: string,
): Promise<{ readonly api: boolean; readonly ui: boolean }> {
    const path = resolve(cwd, file);
    const config = await withDefaultBrowsers(async () => loadConfig(path));
    assertOwnConfig(path, config);
    const settings: unknown = Reflect.get(config, API_SETTINGS_KEY);
    const apis = isRecord(settings) ? settings['api'] : undefined;
    const parts = {
        // An empty list is what a config has before the first API is added.
        api: apis !== undefined && !(isRecord(apis) && Object.keys(apis).length === 0),
        ui: Reflect.get(config, UI_SETTINGS_KEY) !== undefined,
    };
    if (!parts.api && !parts.ui) {
        throw new Error(
            `${path} has neither \`api\` nor \`ui\`, so there is nothing to generate. ${HOW_TO_CONFIGURE} For page objects, add \`ui: { pages: 'tests/pages/*.page.ts' }\`.`,
        );
    }
    return parts;
}

/**
 * Loads a Playwright config and returns its settings for page objects.
 *
 * @param file - The config path, relative to `cwd` unless absolute.
 * @param cwd - The project root.
 * @returns The settings.
 * @throws An `Error` when the config cannot be loaded or was not made with `defineConfig` of this
 *   package.
 *
 * @internal
 */
export async function loadUiSettings(file: string, cwd: string): Promise<ILoadedUiSettings> {
    const path = resolve(cwd, file);
    const config = await withDefaultBrowsers(async () => loadConfig(path));
    assertOwnConfig(path, config);
    const settings: unknown = Reflect.get(config, API_SETTINGS_KEY);
    const { api, apiOptions } = isRecord(settings) ? settings : {};
    const output = isRecord(apiOptions) ? apiOptions['output'] : undefined;
    return {
        ui: Reflect.get(config, UI_SETTINGS_KEY),
        apis: isRecord(api) ? Object.keys(api) : [],
        apiOutput: typeof output === 'string' ? output : DEFAULT_API_OUTPUT,
        testDir: testDirOf(config, dirname(path)) ?? resolve(cwd, 'tests'),
    };
}
