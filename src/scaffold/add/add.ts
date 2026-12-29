// Adds optional layers to a project that already exists. It only writes new files, among them a
// Playwright config if there is none: whatever has to change in an existing file is reported, for
// the user to do.

import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { isRecord } from '../../lib/values/index.ts';
import { PLAYWRIGHT_CONFIG_NAMES } from '../../lib/settings/index.ts';
import { findExistingProject, readIfPresent, type IExistingProject } from './existing-project.ts';
import { resolveOptions, type IScaffoldOptions } from '../options.ts';
import { packageManagerOf, workspaceRootFlags } from '../install/index.ts';
import { assertNoConflicts, exists, type IScaffoldPlan } from '../scaffold.ts';
import {
    GENERATE_ALL_SCRIPT,
    generateScripts,
    renderConfig,
    renderLayers,
    type TOptionalLayer,
} from '../templates.ts';
import { findTestsFolder } from './tests-folder.ts';

/**
 * What to add, and where.
 *
 * @internal
 */
export interface IAdditionRequest {
    /** The layers to add, at least one. */
    readonly layers: readonly TOptionalLayer[];
    /** The existing project's directory. */
    readonly targetDir: string;
    /**
     * Package manager name.
     *
     * @defaultValue The one whose lockfile the project has
     */
    readonly packageManager?: string | undefined;
    /** The address of the site to test. */
    readonly url?: string | undefined;
}

/**
 * A package that a project lists at a version this package does not support.
 */
interface IOutdatedPackage {
    /** The package's name. */
    readonly name: string;
    /** The version or range in the project's `package.json`. */
    readonly listed: string;
    /** The version or range that the layers need. */
    readonly needed: string;
}

/**
 * The files of the layers, and what the project still needs that only its owner should change.
 *
 * @internal
 */
export interface IAdditionPlan extends IScaffoldPlan {
    /** The options the files were rendered with. */
    readonly options: IScaffoldOptions;
    /** The absolute folder of the `package.json` to change. It can be above `targetDir`. */
    readonly manifestDir: string;
    /** Flags for installing in {@link manifestDir}. */
    readonly installFlags: readonly string[];
    /** Whether {@link files} holds a Playwright config, because the project has none. */
    readonly createsConfig: boolean;
    /** Why the files are not in the `testDir` of the project's config, if they are not. */
    readonly folderProblem?: string | undefined;
    /** Whether the project has, or now gets, the identities that the `auth` layer writes. */
    readonly hasIdentities: boolean;
    /** Packages to install: those `package.json` does not list, and the {@link outdated} ones. */
    readonly dependencies: readonly (readonly [name: string, range: string])[];
    /** Packages that `package.json` lists at a version this package does not support. */
    readonly outdated: readonly IOutdatedPackage[];
    /** Scripts the layers need and `package.json` does not have. */
    readonly scripts: readonly (readonly [name: string, command: string])[];
    /** The names of the scripts to run once everything is installed. */
    readonly scriptsToRun: readonly string[];
    /** Existing environment files that are being left in place. */
    readonly keptEnv: readonly string[];
    /** Lines that `.gitignore` lacks. */
    readonly ignored: readonly string[];
}

/** Where `pw-booty-strap/auth` caches tokens, which must never be committed. */
const AUTH_IGNORE_LINE = 'playwright/.auth/';

/** Lines of a `.gitignore` that cover {@link AUTH_IGNORE_LINE}. Playwright's own starter writes the second. */
const AUTH_IGNORE_PATTERN = /^(?:\*\*\/|\/)?playwright\/(?:\.auth\/?)?$/u;

/** Lines of a `.gitignore` that cover {@link AUTH_IGNORE_LINE} in every folder below, too. */
const NESTED_AUTH_IGNORE_PATTERN = /^(?:\*\*\/playwright\/(?:\.auth\/?)?|playwright\/|\.auth\/?)$/u;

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
 * @param project - The project's `package.json`. Of one above `targetDir`, which has scripts for other
 * projects too, only those with a config in `targetDir` count.
 * @returns Its path from `targetDir`, or `undefined` if there is none, so that one
 * has to be created.
 * @throws Any file system error other than "not found".
 */
async function playwrightConfigOf(
    targetDir: string,
    project: IExistingProject,
): Promise<string | undefined> {
    const { manifest, manifestDir } = project;
    const found = await Promise.all(
        PLAYWRIGHT_CONFIG_NAMES.map(async (name) => await exists(path.join(targetDir, name))),
    );
    return (
        PLAYWRIGHT_CONFIG_NAMES.find((_name, index) => found[index] === true) ??
        entriesOf(manifest, 'scripts')
            .map(([, command]) => OWN_CONFIG_SCRIPT.exec(command)?.[1])
            .filter((name) => name !== undefined)
            .map((name) =>
                manifestDir === targetDir
                    ? name
                    : slashed(path.relative(targetDir, path.resolve(manifestDir, name))),
            )
            .find((name) => manifestDir === targetDir || !/^(?:\.\.(?:\/|$)|$)/u.test(name))
    );
}

/**
 * Writes a path with forward slashes.
 *
 * @param file - The path.
 * @returns The same path, as a script or config has it on every system.
 */
const slashed = (file: string): string => file.split(path.sep).join('/');

/**
 * Works out the scripts that the layers need.
 *
 * @param options - The options that the files are rendered with.
 * @param project - The project's `package.json`.
 * @param config - The project's config, or `undefined` for a new one.
 * @returns The scripts to add, and the names of those to run. In a `package.json` above the project, a
 * script goes to the project's folder first, and one whose name is taken gets the folder's name too.
 */
function scriptsFor(
    options: IScaffoldOptions,
    project: IExistingProject,
    config: string | undefined,
): Pick<IAdditionPlan, 'scripts' | 'scriptsToRun'> {
    const { targetDir } = options;
    const { manifest, manifestDir } = project;
    const configNames: readonly string[] = PLAYWRIGHT_CONFIG_NAMES;
    const flag =
        config === undefined || config === '' || configNames.includes(config)
            ? ''
            : ` --config ${config}`;
    const listed = new Map(entriesOf(manifest, 'scripts'));
    const folder = slashed(path.relative(manifestDir, targetDir));
    // Double quotes, because a script also has to run in the Windows shell.
    const enter =
        folder === '' ? '' : `cd ${/^[\w@./-]+$/u.test(folder) ? folder : `"${folder}"`} && `;
    const wanted = generateScripts(options).flatMap(([name, starterCommand]) => {
        const command = `${enter}${starterCommand}${flag}`;
        const isTaken = listed.has(name) && listed.get(name) !== command;
        if (isTaken && enter === '' && name === GENERATE_ALL_SCRIPT) {
            // Other tools, such as Prisma, use this name too. The scripts of the parts do the same.
            return [];
        }
        const isTakenAbove = isTaken && enter !== '';
        return [[isTakenAbove ? `${name}:${path.basename(targetDir)}` : name, command] as const];
    });
    const names = wanted.map(([name]) => name);
    const all = names.find((name) => name.startsWith(GENERATE_ALL_SCRIPT));
    return {
        scripts: wanted.filter(([name]) => !listed.has(name)),
        scriptsToRun: all === undefined ? names : [all],
    };
}

/**
 * Finds what `.gitignore` lacks for a project that saves logins.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param manifestDir - The folder of its `package.json`, whose `.gitignore` counts too.
 * @returns The lines to add to the `.gitignore` in `manifestDir`.
 * @throws Any file system error other than "not found".
 */
async function missingIgnoreLines(
    targetDir: string,
    manifestDir: string,
): Promise<readonly string[]> {
    const covers = async (folder: string, pattern: RegExp): Promise<boolean> => {
        const text = (await readIfPresent(path.join(folder, '.gitignore'))) ?? '';
        return text.split(/\r?\n/u).some((line) => pattern.test(line.trim()));
    };
    if (await covers(targetDir, AUTH_IGNORE_PATTERN)) {
        return [];
    }
    if (manifestDir === targetDir) {
        return [AUTH_IGNORE_LINE];
    }
    return (await covers(manifestDir, NESTED_AUTH_IGNORE_PATTERN))
        ? []
        : [`**/${AUTH_IGNORE_LINE}`];
}

/**
 * Checks whether Git ignores the project's .env, also before the file is copied.
 *
 * @param folder - The project folder.
 * @returns The ignore entry to suggest, if one is needed.
 */
async function envIgnoreLines(folder: string): Promise<readonly string[]> {
    const result = spawnSync('git', ['check-ignore', '-q', '--', '.env'], { cwd: folder });
    if (result.status === 0) {
        return [];
    }
    if (result.status === 1) {
        return ['.env'];
    }
    const text = (await readIfPresent(path.join(folder, '.gitignore'))) ?? '';
    const rule = text
        .split(/\r?\n/u)
        .findLast((line) => /^!?\/?(?:\*\*\/)?(?:\.env|\*)$/u.test(line.trim()));
    return rule !== undefined && !rule.trim().startsWith('!') ? [] : ['.env'];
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
 * @param needed - The version or range that the layers need.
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
 * Compares the packages that the layers need with those that a project lists.
 *
 * @param starter - The `package.json` of a new project with the layers.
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
 * Selects the environment templates that can be added without touching existing files.
 *
 * @param folder - The existing project directory.
 * @param base - The rendered starter files.
 * @returns The environment files to add or keep, and whether a new config should use literals.
 */
async function planEnvFiles(
    folder: string,
    base: IScaffoldPlan['files'],
): Promise<{
    readonly files: IScaffoldPlan['files'];
    readonly kept: readonly string[];
    readonly preserveEnv: boolean;
}> {
    const names = await readdir(folder);
    const modules = names.filter((name) => name.toLowerCase().startsWith('env.'));
    const hasExample = await exists(path.join(folder, '.env.example'));
    const hasDotEnv = await exists(path.join(folder, '.env'));
    return {
        files: base.filter(
            ({ path: file }) =>
                (file === 'env.ts' && modules.length === 0) ||
                (file === '.env.example' && !hasExample),
        ),
        kept: [...modules, ...(hasExample ? ['.env.example'] : []), ...(hasDotEnv ? ['.env'] : [])],
        preserveEnv: modules.length > 0 || hasDotEnv,
    };
}

/**
 * Works out what adding layers would write and what is left to the user, writing nothing.
 *
 * @remarks
 * The dependencies are read from the base `package.json` template, rendered for the layers, so that
 * they match what a new project gets. TypeScript is left out, because Playwright
 * runs `.ts` files without it.
 *
 * @param request - What to add, and where.
 * @returns The plan, whose files can be passed to `writeFiles`.
 * @throws {@link OptionsError} If the directory has no readable `package.json` to use, or the package
 * manager is unknown.
 * @throws {@link ConflictError} If any file of any layer already exists.
 *
 * @internal
 */
export async function planAddition(request: IAdditionRequest): Promise<IAdditionPlan> {
    const { layers } = request;
    const targetDir = path.resolve(request.targetDir);
    const project = await findExistingProject(targetDir);
    const { manifest, manifestDir } = project;
    const config = await playwrightConfigOf(targetDir, project);
    const tests = await findTestsFolder(targetDir, config);
    const options = resolveOptions({
        targetDir,
        testsDir: tests.folder,
        packageManager: request.packageManager ?? packageManagerOf(targetDir),
        url: request.url,
        ...Object.fromEntries(layers.map((layer) => [layer, true])),
    });
    const createsConfig = config === undefined;
    const base = await renderLayers(options, ['base']);
    const env = await planEnvFiles(targetDir, base);
    const files = [
        ...(createsConfig ? await renderConfig(options, env.preserveEnv) : []),
        ...env.files,
        ...(await renderLayers(options, layers)),
    ];
    await assertNoConflicts(
        targetDir,
        files.map((file) => file.path),
        [
            'Move or rename these files first, then run the command again.',
            ...(layers.length > 1 ? ['If you have one of the layers already, leave it out.'] : []),
        ].join(' '),
    );

    const starterText = base.find((file) => file.path === 'package.json')?.content;
    const starter: unknown = JSON.parse(starterText ?? '{}');
    return {
        targetDir,
        files,
        options,
        manifestDir,
        installFlags: workspaceRootFlags(options.packageManager, manifestDir, manifest),
        createsConfig,
        folderProblem: tests.problem,
        hasIdentities:
            options.auth ||
            (await exists(path.join(targetDir, options.testsDir, 'auth/identities.ts'))),
        ...packagesFor(starter, manifest),
        ...scriptsFor(options, project, config),
        keptEnv: env.kept,
        ignored: [
            ...(await envIgnoreLines(targetDir)).map((line) =>
                manifestDir === targetDir
                    ? line
                    : path
                          .relative(manifestDir, path.join(targetDir, line))
                          .split(path.sep)
                          .join('/'),
            ),
            ...(options.api || options.auth
                ? await missingIgnoreLines(targetDir, manifestDir)
                : []),
        ],
    };
}
