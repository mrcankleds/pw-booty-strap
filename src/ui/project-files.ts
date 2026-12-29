import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { IUiOptions } from '../define-config.ts';
import type { ILoadedUiSettings } from '../generate/index.ts';
import { GENERATED_TESTS } from '../lib/api-files.ts';
import {
    DEFAULT_PAGES,
    GENERATED_UI_TESTS,
    PAGE_DATA_FILE,
    SMALL_SCREEN_WIDTH,
} from '../lib/ui-files.ts';
import { parseUiSettings, UI_TEST_KINDS, type TUiTestKind } from './settings.ts';

/** The entry point of this package with the `test` that every project has. */
export const PACKAGE_FIXTURES = 'pw-booty-strap/pom';

/** Where the files are that the generator reads and writes. Every path is absolute. */
export interface IUiProject {
    /** The project root. */
    readonly cwd: string;
    /** The folder of the project's tests. */
    readonly testDir: string;
    /** The file that exports the page objects. */
    readonly pages: string;
    /** The user's file beside it. */
    readonly pageData: string;
    /** The file with the project's `test`, or `undefined` for that of this package. */
    readonly fixtures: string | undefined;
    /** The folder of the generated UI tests. */
    readonly output: string;
    /** The folder of the generated API tests. */
    readonly apiTests: string;
    /** Whether the `test` has an `api` fixture. */
    readonly hasApi: boolean;
    /** The kinds of tests to write. */
    readonly kinds: ReadonlySet<TUiTestKind>;
    /** The paths that the test of links and images leaves alone. */
    readonly ignoredLinks: readonly string[];
    /** How wide a small screen is, in CSS pixels. */
    readonly smallScreenWidth: number;
}

/**
 * Whether a project has Lighthouse. One from before these tests does not, and gets none until it asks
 * for them.
 *
 * @param cwd - The project root.
 * @returns `true` when the package is installed.
 */
function hasLighthouse(cwd: string): boolean {
    try {
        createRequire(join(cwd, 'package.json')).resolve('lighthouse');
        return true;
    } catch {
        return false;
    }
}

/**
 * Reads which kinds of tests to write. Each is on unless the settings say otherwise.
 *
 * @param ui - The settings.
 * @param cwd - The project root.
 * @returns The kinds that are on.
 */
function wantedKinds(ui: IUiOptions, cwd: string): ReadonlySet<TUiTestKind> {
    return new Set(
        UI_TEST_KINDS.filter((kind) =>
            kind === 'lighthouse' ? (ui[kind] ?? hasLighthouse(cwd)) : ui[kind] !== false,
        ),
    );
}

/**
 * Reads how wide the screen is in the tests of small screens.
 *
 * @param ui - The settings.
 * @returns The width, in CSS pixels.
 */
function screenWidth(ui: IUiOptions): number {
    const screen = typeof ui.smallScreens === 'object' ? ui.smallScreens : {};
    return screen.width ?? SMALL_SCREEN_WIDTH;
}

/**
 * Finds the files of a project, which may not have any page objects yet.
 *
 * @param loaded - What the config says.
 * @param configFile - The config, for messages.
 * @param cwd - The project root.
 * @returns The files.
 * @throws An `Error` when a setting is wrong, or the file with the `test` is missing.
 *
 * @internal
 */
export function findUiFiles(
    loaded: ILoadedUiSettings,
    configFile: string,
    cwd: string,
): IUiProject {
    const { apis, apiOutput, testDir } = loaded;
    const ui = parseUiSettings(loaded.ui, configFile);
    const pages = resolve(cwd, ui.pages ?? DEFAULT_PAGES);
    const registry = resolve(cwd, apiOutput, 'index.ts');
    const generated = apis.length > 0 ? registry : undefined;
    const fixtures = ui.fixtures === undefined ? generated : resolve(cwd, ui.fixtures);
    if (fixtures !== undefined && !existsSync(fixtures)) {
        throw new Error(
            fixtures === generated
                ? `${shownPath(cwd, fixtures)} is missing. Run \`pw-booty-strap generate-api\` first.`
                : `${shownPath(cwd, fixtures)}, which \`ui.fixtures\` in ${configFile} names, is missing.`,
        );
    }
    return {
        cwd,
        testDir,
        pages,
        pageData: join(dirname(pages), PAGE_DATA_FILE),
        fixtures,
        output: join(testDir, GENERATED_UI_TESTS),
        apiTests: join(testDir, GENERATED_TESTS),
        hasApi: apis.length > 0,
        kinds: wantedKinds(ui, cwd),
        ignoredLinks: (typeof ui.links === 'object' ? ui.links.ignore : undefined) ?? [],
        smallScreenWidth: screenWidth(ui),
    };
}

/**
 * Finds the files of a project that has page objects.
 *
 * @param loaded - What the config says.
 * @param configFile - The config, for messages.
 * @param cwd - The project root.
 * @returns The files.
 * @throws An `Error` when a setting is wrong, or a file that it names is missing.
 *
 * @internal
 */
export function findUiProject(
    loaded: ILoadedUiSettings,
    configFile: string,
    cwd: string,
): IUiProject {
    const pages = resolve(cwd, parseUiSettings(loaded.ui, configFile).pages ?? DEFAULT_PAGES);
    if (!existsSync(pages)) {
        throw new Error(
            `${shownPath(cwd, pages)} is missing. It should export your page objects, such as \`export { LoginPage } from './LoginPage.js';\`. If they are elsewhere, set \`ui: { pages: '…' }\` in ${configFile}.`,
        );
    }
    return findUiFiles(loaded, configFile, cwd);
}

/**
 * Shows a path the way a user would write it.
 *
 * @param cwd - The project root.
 * @param path - The absolute path.
 * @returns The path from the root, with forward slashes.
 *
 * @internal
 */
export function shownPath(cwd: string, path: string): string {
    return relative(cwd, path).split(sep).join('/');
}
