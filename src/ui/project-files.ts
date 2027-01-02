import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { IUiOptions } from '../define-config.ts';
import { importPath, quote, type ILoadedUiSettings } from '../generate/index.ts';
import {
    GENERATED_TESTS,
    DEFAULT_PAGES,
    GENERATED_UI_TESTS,
    PAGE_DATA_FILE,
} from '../lib/settings/index.ts';
import { isPattern, parsePagePattern, type IPagePattern } from './page-pattern.ts';
import { parseUiSettings, UI_TEST_KINDS, type TUiTestKind } from './settings.ts';
import { LIGHTHOUSE_PACKAGE } from '../lib/optional-packages.ts';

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
    /** Which files that one is written from, or `undefined` when the user writes it. */
    readonly pattern: IPagePattern | undefined;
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
}

/**
 * Renders the imports of the class that a file calls and of `test`.
 *
 * @param className - The class.
 * @param folder - The folder of the file.
 * @param fixtures - The file with the project's `test`, or `undefined` for that of this package.
 * @param entry - Where this package is imported from.
 * @returns The lines.
 *
 * @internal
 */
export function testImports(
    className: 'LinkTests' | 'PageReader' | 'PageTests',
    folder: string,
    fixtures: string | undefined,
    entry: string = PACKAGE_FIXTURES,
): readonly string[] {
    return fixtures === undefined
        ? [`import { ${className}, test } from ${quote(entry)};`]
        : [
              `import { ${className} } from ${quote(entry)};`,
              `import { test } from ${quote(importPath(folder, fixtures))};`,
          ];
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
        createRequire(join(cwd, 'package.json')).resolve(LIGHTHOUSE_PACKAGE);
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
        UI_TEST_KINDS.filter(
            (kind) =>
                ui[kind] !== false &&
                (kind !== 'lighthouse' || ui.lighthouse !== undefined || hasLighthouse(cwd)),
        ),
    );
}

/**
 * Finds the file that exports the page objects.
 *
 * @param ui - The settings, which are correct.
 * @param cwd - The project root.
 * @returns Its absolute path, and the pattern that it is written from, if any.
 */
function findPages(ui: IUiOptions, cwd: string): Pick<IUiProject, 'pages' | 'pattern'> {
    const { pages = DEFAULT_PAGES } = ui;
    const pattern = isPattern(pages) ? parsePagePattern(pages) : undefined;
    // `.tsx` files are exported from a `.ts` file.
    const index = pattern && join(pattern.folder, `index${pattern.extension.replace(/x$/u, '')}`);
    return { pages: resolve(cwd, index ?? pages), pattern };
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
    const { pages, pattern } = findPages(ui, cwd);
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
        pattern,
        pageData: join(dirname(pages), PAGE_DATA_FILE),
        fixtures,
        output: join(testDir, GENERATED_UI_TESTS),
        apiTests: join(testDir, GENERATED_TESTS),
        hasApi: apis.length > 0,
        kinds: wantedKinds(ui, cwd),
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
    const { pages, pattern } = findPages(parseUiSettings(loaded.ui, configFile), cwd);
    if (pattern === undefined && !existsSync(pages)) {
        throw new Error(
            `${shownPath(cwd, pages)} is missing. It should export your page objects, such as \`export { LoginPage } from './LoginPage.js';\`. If they are elsewhere, or you would rather not list them, set \`ui: { pages: 'tests/pages/*.page.ts' }\` in ${configFile}.`,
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
