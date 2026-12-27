// Adds one optional layer to a project that already exists. It only writes new files, among them a
// Playwright config if there is none: whatever has to change in an existing file is reported, for
// the user to do.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isRecord } from '../lib/is-record.ts';
import { isMissingPathError } from '../lib/missing-path.ts';
import { PLAYWRIGHT_CONFIG_NAMES } from '../lib/playwright-config-names.ts';
import { OptionsError, resolveOptions, type IScaffoldOptions } from './options.ts';
import { packageManagerOf } from './package-manager.ts';
import { assertNoConflicts, exists, type IScaffoldPlan } from './scaffold.ts';
import { renderConfig, renderLayers, type TOptionalLayer } from './templates.ts';
import { findTestsFolder } from './tests-folder.ts';

/**
 * What to add, and where.
 *
 * @internal
 */
export interface IAdditionRequest {
    /** The layer to add. */
    readonly layer: TOptionalLayer;
    /** The existing project's directory. */
    readonly targetDir: string;
    /**
     * Package manager name.
     *
     * @defaultValue The one whose lockfile the project has
     */
    readonly packageManager?: string | undefined;
}

/**
 * A package that a project lists at a version this package does not support.
 */
interface IOutdatedPackage {
    /** The package's name. */
    readonly name: string;
    /** The version or range in the project's `package.json`. */
    readonly listed: string;
    /** The version or range that the layer needs. */
    readonly needed: string;
}

/**
 * The files of a layer, and what the project still needs that only its owner should change.
 *
 * @internal
 */
export interface IAdditionPlan extends IScaffoldPlan {
    /** The options the files were rendered with. */
    readonly options: IScaffoldOptions;
    /** Whether {@link files} holds a Playwright config, because the project has none. */
    readonly createsConfig: boolean;
    /** Why the files are not in the `testDir` of the project's config, if they are not. */
    readonly folderProblem?: string | undefined;
    /** Whether the project has the identities that the `auth` layer writes. */
    readonly hasIdentities: boolean;
    /** Packages to install: those `package.json` does not list, and the {@link outdated} ones. */
    readonly dependencies: readonly (readonly [name: string, range: string])[];
    /** Packages that `package.json` lists at a version this package does not support. */
    readonly outdated: readonly IOutdatedPackage[];
    /** Scripts the layer needs and `package.json` does not have. */
    readonly scripts: readonly (readonly [name: string, command: string])[];
    /** Lines that `.gitignore` lacks. */
    readonly ignored: readonly string[];
}

/** Where `pw-booty-strap/auth` caches tokens, which must never be committed. */
const AUTH_IGNORE_LINE = 'playwright/.auth/';

/** Lines of a `.gitignore` that cover {@link AUTH_IGNORE_LINE}. Playwright's own starter writes the second. */
const AUTH_IGNORE_PATTERN = /^\/?playwright\/(?:\.auth\/?)?$/u;

/**
 * Reads a file of the existing project, if it is there.
 *
 * @param file - The file's path.
 * @returns Its contents, or `undefined` if it does not exist.
 * @throws Any other file system error.
 */
async function readIfPresent(file: string): Promise<string | undefined> {
    try {
        return await readFile(file, 'utf8');
    } catch (error: unknown) {
        if (isMissingPathError(error)) {
            return undefined;
        }
        throw error;
    }
}

/**
 * Reads the string entries of one object field of a `package.json`.
 *
 * @param manifest - The parsed manifest.
 * @param field - The field, such as `"scripts"`.
 * @returns Its names and values, or none if the field is missing.
 */
function entriesOf(manifest: unknown, field: string): [string, string][] {
    const value = isRecord(manifest) ? manifest[field] : undefined;
    return isRecord(value)
        ? Object.entries(value).flatMap(([name, text]): [string, string][] =>
              typeof text === 'string' ? [[name, text]] : [],
          )
        : [];
}

/** A script that runs Playwright with a config of its own, such as `playwright test -c e2e/ci.config.ts`. */
const OWN_CONFIG_SCRIPT = /\bplaywright\b.*\s(?:-c|--config)\b[\s=]*["']?([^\s"']*)/u;

/**
 * Finds a project's Playwright config, in its folder or named by one of its scripts.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param manifest - The project's parsed `package.json`.
 * @returns Its path as a script or Playwright names it, or `undefined` if there is none, so that one
 * has to be created.
 * @throws Any file system error other than "not found".
 */
async function playwrightConfigOf(
    targetDir: string,
    manifest: unknown,
): Promise<string | undefined> {
    const found = await Promise.all(
        PLAYWRIGHT_CONFIG_NAMES.map(async (name) => await exists(path.join(targetDir, name))),
    );
    return (
        PLAYWRIGHT_CONFIG_NAMES.find((_name, index) => found[index] === true) ??
        entriesOf(manifest, 'scripts')
            .map(([, command]) => OWN_CONFIG_SCRIPT.exec(command)?.[1])
            .find((name) => name !== undefined)
    );
}

/**
 * Makes a script of a layer use the project's config, when the commands would not find it.
 *
 * @param command - The script, such as `pw-booty-strap generate-ui`.
 * @param config - The project's config, or `undefined` for a new one.
 * @returns The script, with `--config` if it is needed.
 */
function withConfig(command: string, config: string | undefined): string {
    const names: readonly string[] = PLAYWRIGHT_CONFIG_NAMES;
    return config === undefined || config === '' || names.includes(config)
        ? command
        : `${command} --config ${config}`;
}

/**
 * Reads the `package.json` of the project being added to.
 *
 * @param targetDir - Absolute path of the project directory.
 * @returns The parsed manifest.
 * @throws {@link OptionsError} If there is none, or it is not valid JSON.
 */
async function existingManifest(targetDir: string): Promise<unknown> {
    const text = await readIfPresent(path.join(targetDir, 'package.json'));
    if (text === undefined) {
        throw new OptionsError(
            `There is no package.json in ${targetDir}, and add only extends an existing project.\nTo create a new one, run: pw-booty-strap <directory>`,
        );
    }
    try {
        const manifest: unknown = JSON.parse(text);
        return manifest;
    } catch {
        throw new OptionsError(`The package.json in ${targetDir} is not valid JSON. Fix it first.`);
    }
}

/**
 * Reads the lowest version that a simple range allows.
 *
 * @param range - A version, optionally after `^`, `~` or `=`, such as `"^1.66.1"`.
 * @returns Its major, minor and patch numbers, or `undefined` for anything else, such as a tag,
 * `workspace:*` or a prerelease.
 */
function lowestVersion(range: string): readonly number[] | undefined {
    const parts = /^[\^~=]?\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/u.exec(range.trim())?.slice(1);
    return parts?.map((part: string | undefined) => Number(part ?? 0));
}

/**
 * Tells whether a listed version is one that this package does not support.
 *
 * @param listed - The version or range in the project's `package.json`.
 * @param needed - The version or range that the layer needs.
 * @returns `true` when it starts below the needed range, or when an exact prerelease is needed
 * and another version is listed. `false` when the listed text cannot be judged.
 */
function isUnsupported(listed: string, needed: string): boolean {
    const have = lowestVersion(listed);
    if (have === undefined) {
        // Another prerelease of a package that is needed at exactly one.
        return (
            lowestVersion(needed) === undefined && /^[\^~=]?\d/u.test(listed) && listed !== needed
        );
    }
    const need = lowestVersion(needed);
    if (need === undefined) {
        return true;
    }
    const index = need.findIndex((part, at) => part !== have[at]);
    return index !== -1 && (have[index] ?? 0) < (need[index] ?? 0);
}

/**
 * Finds what `.gitignore` lacks for a project that saves logins.
 *
 * @param targetDir - Absolute path of the project directory.
 * @returns The lines to add.
 * @throws Any file system error other than "not found".
 */
async function missingIgnoreLines(targetDir: string): Promise<readonly string[]> {
    const text = (await readIfPresent(path.join(targetDir, '.gitignore'))) ?? '';
    return text.split(/\r?\n/u).some((line) => AUTH_IGNORE_PATTERN.test(line.trim()))
        ? []
        : [AUTH_IGNORE_LINE];
}

/**
 * Compares the packages that a layer needs with those that a project lists.
 *
 * @param starter - The `package.json` of a new project with the layer.
 * @param manifest - The project's parsed `package.json`.
 * @returns The packages to install, and those of them that are listed at an unsupported version.
 */
function packagesFor(
    starter: unknown,
    manifest: unknown,
): Pick<IAdditionPlan, 'dependencies' | 'outdated'> {
    const listed = new Map(
        ['dependencies', 'devDependencies'].flatMap((field) => entriesOf(manifest, field)),
    );
    // Playwright runs `.ts` files without TypeScript, and any release of the Node types will do.
    const needed = entriesOf(starter, 'devDependencies').filter(([name]) => name !== 'typescript');
    const outdated = needed.flatMap(([name, range]): IOutdatedPackage[] => {
        const current = listed.get(name);
        return current !== undefined && name !== '@types/node' && isUnsupported(current, range)
            ? [{ name, listed: current, needed: range }]
            : [];
    });
    return {
        dependencies: needed.filter(
            ([name]) => !listed.has(name) || outdated.some((entry) => entry.name === name),
        ),
        outdated,
    };
}

/**
 * Works out what adding a layer would write and what is left to the user, writing nothing.
 *
 * @remarks
 * The dependencies and scripts are read from the base `package.json` template, rendered for the
 * layer, so that they match what a new project gets. TypeScript is left out, because Playwright
 * runs `.ts` files without it.
 *
 * @param request - What to add, and where.
 * @returns The plan, whose files can be passed to `writeFiles`.
 * @throws {@link OptionsError} If the directory has no readable `package.json`, or the package
 * manager is unknown.
 * @throws {@link ConflictError} If any file of the layer already exists.
 *
 * @internal
 */
export async function planAddition(request: IAdditionRequest): Promise<IAdditionPlan> {
    const targetDir = path.resolve(request.targetDir);
    const manifest = await existingManifest(targetDir);
    const config = await playwrightConfigOf(targetDir, manifest);
    const tests = await findTestsFolder(targetDir, config);
    const options = resolveOptions({
        targetDir,
        testsDir: tests.folder,
        packageManager: request.packageManager ?? packageManagerOf(targetDir),
        [request.layer]: true,
    });
    const createsConfig = config === undefined;
    const files = [
        ...(createsConfig ? await renderConfig(options) : []),
        ...(await renderLayers(options, [request.layer])),
    ];
    await assertNoConflicts(
        targetDir,
        files.map((file) => file.path),
        'Move or rename these files first, then run the command again.',
    );

    const starterText = (await renderLayers(options, ['base'])).find(
        (file) => file.path === 'package.json',
    )?.content;
    const starter: unknown = JSON.parse(starterText ?? '{}');
    const scripts = new Set(entriesOf(manifest, 'scripts').map(([name]) => name));
    return {
        targetDir,
        files,
        options,
        createsConfig,
        folderProblem: tests.problem,
        hasIdentities: await exists(path.join(targetDir, options.testsDir, 'auth/identities.ts')),
        ...packagesFor(starter, manifest),
        scripts: entriesOf(starter, 'scripts')
            .filter(([name]) => name.endsWith(':generate') && !scripts.has(name))
            .map(([name, command]) => [name, withConfig(command, config)] as const),
        ignored: request.layer === 'pom' ? [] : await missingIgnoreLines(targetDir),
    };
}
