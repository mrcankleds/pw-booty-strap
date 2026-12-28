import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { IUiOptions } from '../define-config.ts';
import type { ILoadedUiSettings } from '../generate/index.ts';
import { GENERATED_TESTS } from '../lib/api-files.ts';
import { DEFAULT_PAGES, GENERATED_UI_TESTS, PAGE_DATA_FILE } from '../lib/ui-files.ts';
import { parseUiSettings } from './settings.ts';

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
    /** Whether to write accessibility tests. */
    readonly accessibility: boolean;
    /** Whether to write Lighthouse tests. */
    readonly lighthouse: boolean;
    /** Whether to write tests of a small screen. */
    readonly smallScreens: boolean;
    /** The paths that the test of links and images leaves alone, or `undefined` for no such test. */
    readonly ignoredLinks: readonly string[] | undefined;
    /** Whether to write tests that pages need a sign-in. */
    readonly signIn: boolean;
    /** Whether to write tests of what a page does with its API. */
    readonly apiData: boolean;
}

/**
 * Whether to write Lighthouse tests. A project from before these tests, which does not have the
 * package, gets none until it asks for them.
 *
 * @param wanted - What the settings say, if anything.
 * @param cwd - The project root.
 * @returns What the settings say, or else whether the package is installed.
 */
function writesLighthouse(wanted: boolean | undefined, cwd: string): boolean {
    if (wanted !== undefined) {
        return wanted;
    }
    try {
        createRequire(join(cwd, 'package.json')).resolve('lighthouse');
        return true;
    } catch {
        return false;
    }
}

/**
 * Reads which paths the test of links and images leaves alone.
 *
 * @param links - What the settings say, if anything.
 * @returns The paths, or `undefined` when there is to be no such test.
 */
function ignoredLinksOf(links: IUiOptions['links'] = true): readonly string[] | undefined {
    if (typeof links === 'object') {
        return links.ignore ?? [];
    }
    return links ? [] : undefined;
}

/**
 * Reads which kinds of tests to write.
 *
 * @param ui - The settings.
 * @param cwd - The project root.
 * @returns Each kind, on unless the settings say otherwise.
 */
function testKinds(
    ui: IUiOptions,
    cwd: string,
): Pick<
    IUiProject,
    'accessibility' | 'apiData' | 'ignoredLinks' | 'lighthouse' | 'signIn' | 'smallScreens'
> {
    const { accessibility = true, smallScreens = true, signIn = true, apiData = true } = ui;
    return {
        accessibility,
        lighthouse: writesLighthouse(ui.lighthouse, cwd),
        smallScreens,
        ignoredLinks: ignoredLinksOf(ui.links),
        signIn,
        apiData,
    };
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
        ...testKinds(ui, cwd),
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
