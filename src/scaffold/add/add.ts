// Adds optional layers to a project that already exists. It only writes new files, among them a
// Playwright config if there is none: whatever has to change in an existing file is reported, for
// the user to do.

import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { readIfPresent } from '../../lib/files/index.ts';
import { listOf } from '../../lib/values/index.ts';
import { PLAYWRIGHT_CONFIG_NAMES } from '../../lib/settings/index.ts';
import type { IAiSettings } from '../ai/index.ts';
import { planAi, planCi, planLint } from './extras/index.ts';
import {
    entriesOf,
    findExistingProject,
    findTestsFolder,
    ownConfig,
    packagesFor,
    scriptsFor,
    slashed,
    type IExistingProject,
    type IOutdatedPackage,
    type ITestsFolder,
} from './project/index.ts';
import { resolveOptions, type IScaffoldOptions } from '../options.ts';
import { packageManagerOf, workspaceRootFlags } from '../install/index.ts';
import { assertNoConflicts, exists, type IScaffoldPlan } from '../scaffold.ts';
import { renderConfig, renderLayers, type TOptionalLayer } from '../templates.ts';

/**
 * What to add, and where.
 *
 * @internal
 */
export interface IAdditionRequest {
    /** The layers to add. */
    readonly layers: readonly TOptionalLayer[];
    /** Whether to add ESLint. */
    readonly lint?: boolean;
    /** Whether to add a GitHub Actions workflow. */
    readonly ci?: boolean;
    /** Which AI assistants get a skill. */
    readonly ai?: IAiSettings | undefined;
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
    /** The config that commands have to name, because Playwright does not find it by itself. */
    readonly ownConfig: string | undefined;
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
    /** The commands to run once everything is installed. */
    readonly commandsToRun: readonly string[];
    /** Existing environment files that are being left in place. */
    readonly keptEnv: readonly string[];
    /** Lines that `.gitignore` lacks. */
    readonly ignored: readonly string[];
    /** Other changes for the user to make: what to do, then the lines to copy. */
    readonly edits: readonly (readonly string[])[];
    /** What else to know, one section per subject. */
    readonly notes: readonly (readonly string[])[];
}

/**
 * What an addition that is no layer, such as ESLint, puts in the plan of the layers.
 *
 * @internal
 */
export type TPartialAddition = Pick<
    IAdditionPlan,
    'files' | 'dependencies' | 'outdated' | 'scripts' | 'commandsToRun' | 'edits' | 'notes'
>;

/**
 * The project that something is added to.
 *
 * @internal
 */
export interface IAdditionPlace {
    /** Absolute path of the project directory. */
    readonly targetDir: string;
    /** Its `package.json`. */
    readonly project: IExistingProject;
    /** Its Playwright config, relative to `targetDir`, or `undefined` if there is none. */
    readonly config: string | undefined;
    /** The folder of its tests. */
    readonly tests: ITestsFolder;
    /** The options to render files with. */
    readonly options: IScaffoldOptions;
}

/** Where `pw-booty-strap/auth` caches tokens, which must never be committed. */
const AUTH_IGNORE_LINE = 'playwright/.auth/';

/** Lines of a `.gitignore` that cover {@link AUTH_IGNORE_LINE}. Playwright's own starter writes the second. */
const AUTH_IGNORE_PATTERN = /^(?:\*\*\/|\/)?playwright\/(?:\.auth\/?)?$/u;

/** Lines of a `.gitignore` that cover {@link AUTH_IGNORE_LINE} in every folder below, too. */
const NESTED_AUTH_IGNORE_PATTERN = /^(?:\*\*\/playwright\/(?:\.auth\/?)?|playwright\/|\.auth\/?)$/u;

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
 * @param place - The project.
 * @param layers - The layers to add, at least one.
 * @returns The plan.
 */
async function planLayers(
    place: IAdditionPlace,
    layers: readonly TOptionalLayer[],
): Promise<IAdditionPlan> {
    const { targetDir, project, config, tests, options } = place;
    const { manifest, manifestDir } = project;
    const createsConfig = config === undefined;
    const base = await renderLayers(options, ['base']);
    const env = await planEnvFiles(targetDir, base);
    const starterText = base.find((file) => file.path === 'package.json')?.content;
    const { scripts, commandsToRun } = scriptsFor(options, project, config);
    const starter: unknown = JSON.parse(starterText ?? '{}');
    return {
        ...emptyPlan(place),
        files: [
            ...(createsConfig ? await renderConfig(options, env.preserveEnv) : []),
            ...env.files,
            ...(await renderLayers(options, layers)),
        ],
        createsConfig,
        folderProblem: tests.problem,
        hasIdentities:
            options.auth ||
            (await exists(path.join(targetDir, options.testsDir, 'auth/identities.ts'))),
        ...packagesFor(starter, manifest),
        scripts,
        // A script above the project can check other projects too.
        commandsToRun: listOf(
            commandsToRun,
            manifestDir === targetDir &&
                entriesOf(manifest, 'scripts').some(([name]) => name === 'typecheck') &&
                `${options.packageManager} run typecheck`,
        ),
        ownConfig: ownConfig(config),
        keptEnv: env.kept,
        ignored: [
            ...(await envIgnoreLines(targetDir)).map((line) =>
                slashed(path.relative(manifestDir, path.join(targetDir, line))),
            ),
            ...(options.api || options.auth
                ? await missingIgnoreLines(targetDir, manifestDir)
                : []),
        ],
    };
}

/**
 * Describes an addition to a project before anything is in it.
 *
 * @param place - The project.
 * @returns The plan, which writes and asks for nothing.
 */
function emptyPlan(place: IAdditionPlace): IAdditionPlan {
    const { targetDir, project, options } = place;
    const { manifest, manifestDir } = project;
    return {
        targetDir,
        options,
        manifestDir,
        installFlags: workspaceRootFlags(options.packageManager, manifestDir, manifest),
        files: [],
        createsConfig: false,
        hasIdentities: false,
        dependencies: [],
        outdated: [],
        scripts: [],
        commandsToRun: [],
        ownConfig: undefined,
        keptEnv: [],
        ignored: [],
        edits: [],
        notes: [],
    };
}

/**
 * Adds something beside the layers to their plan.
 *
 * @param plan - The plan so far.
 * @param addition - What else to add.
 * @returns The plan with both.
 */
const combine = (plan: IAdditionPlan, addition: TPartialAddition): IAdditionPlan => ({
    ...plan,
    files: [...plan.files, ...addition.files],
    dependencies: [...plan.dependencies, ...addition.dependencies],
    outdated: [...plan.outdated, ...addition.outdated],
    scripts: [...plan.scripts, ...addition.scripts],
    commandsToRun: [...plan.commandsToRun, ...addition.commandsToRun],
    edits: [...plan.edits, ...addition.edits],
    notes: [...plan.notes, ...addition.notes],
});

/**
 * Works out what an addition would write and what is left to the user, writing nothing.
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
    const config = await playwrightConfigOf(targetDir, project);
    const tests = await findTestsFolder(targetDir, config);
    const options = resolveOptions({
        targetDir,
        testsDir: tests.folder,
        packageManager: request.packageManager ?? packageManagerOf(targetDir),
        url: request.url,
        ai: request.ai,
        ...Object.fromEntries(layers.map((layer) => [layer, true])),
    });
    const place = { targetDir, project, config, tests, options };
    const added = layers.length === 0 ? emptyPlan(place) : await planLayers(place, layers);
    const additions = [
        ...(request.lint === true ? [await planLint(place)] : []),
        ...(request.ci === true ? [await planCi(place, layers)] : []),
        ...(request.ai === undefined ? [] : [await planAi(place, request.ai, layers)]),
    ];
    const plan = additions.reduce(combine, added);
    await assertNoConflicts(
        targetDir,
        plan.files.map((file) => file.path),
        [
            'Move or rename these files first, then run the command again.',
            ...(layers.length > 1 ? ['If you have one of the layers already, leave it out.'] : []),
        ].join(' '),
    );
    return plan;
}
