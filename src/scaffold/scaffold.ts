import { lstat, mkdir, open, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isRecord } from '../lib/values/index.ts';
import { isMissingPathError } from '../lib/files/index.ts';
import { PLAYWRIGHT_CONFIG_NAMES } from '../lib/settings/index.ts';
import { ESLINT_CONFIG_NAMES } from './lint/index.ts';
import { OptionsError, type IScaffoldOptions } from './options.ts';
import { renderProject, type IGeneratedFile } from './templates.ts';

/**
 * Thrown by {@link scaffoldProject} when files that it would create already exist.
 *
 * @remarks
 * Nothing is written when this is thrown. The message lists each conflicting file and suggests
 * how to proceed.
 *
 * @internal
 */
export class ConflictError extends Error {
    /** Identifies the error type, for example when it is logged. */
    public override readonly name = 'ConflictError';
    /** Conflicting paths, relative to the target directory. */
    public readonly conflicts: readonly string[];

    /**
     * Creates the error, with a message that lists every conflict.
     *
     * @param targetDir - The directory that was being scaffolded.
     * @param conflicts - Conflicting paths, relative to `targetDir`.
     * @param advice - What to do about them.
     * @param blocked - Those that are links or files where a folder is needed.
     */
    public constructor(
        targetDir: string,
        conflicts: readonly string[],
        advice = 'Choose an empty or new directory, or move/rename these files first.',
        blocked: ReadonlySet<string> = new Set(),
    ) {
        super(
            [
                `Refusing to overwrite existing files in ${targetDir}:`,
                ...conflicts.map(
                    (file) =>
                        `  - ${file}${blocked.has(file) ? ' (a link or a file, where a real folder is needed)' : ''}`,
                ),
                `Nothing was written. ${advice}`,
            ].join('\n'),
        );
        this.conflicts = conflicts;
    }
}

/** What to do in a folder that already has a project, instead of moving its files away. */
const EXISTING_PROJECT_ADVICE = [
    'This folder already has a project. Keep it as it is, and either:',
    '  - give the tests a folder of their own:   pw-booty-strap e2e',
    '  - or, if it already uses Playwright Test: pw-booty-strap add pom (or api, auth, or several)',
].join('\n');

/**
 * What {@link scaffoldProject} created.
 *
 * @internal
 */
export interface IScaffoldResult {
    /** Absolute path of the project directory. */
    readonly targetDir: string;
    /** Files written, relative to `targetDir`. */
    readonly files: readonly string[];
}

/**
 * Classifies whatever is at a path, without following symbolic links.
 *
 * @param absolute - Absolute path to inspect.
 * @returns `'directory'` for a real directory, `'missing'` if nothing is there, and `'other'` for
 * a symbolic link (including a broken one) or anything else that is not a directory.
 * @throws Any file system error other than "not found", such as a permissions failure.
 */
const classifyPath = async (absolute: string): Promise<'directory' | 'missing' | 'other'> => {
    try {
        // lstat, unlike stat, does not follow symbolic links, so a broken link still counts.
        return (await lstat(absolute)).isDirectory() ? 'directory' : 'other';
    } catch (error: unknown) {
        // "Not found" is the expected answer here; anything else (e.g. permissions) is a real error.
        if (isMissingPathError(error)) {
            return 'missing';
        }
        throw error;
    }
};

/**
 * Checks whether anything exists at a path, including a broken symbolic link.
 *
 * @param file - The path to test.
 * @returns `true` if the path exists, or `false` if it does not.
 * @throws Any file system error other than "not found", such as a permissions failure.
 *
 * @internal
 */
export const exists = async (file: string): Promise<boolean> =>
    (await classifyPath(file)) !== 'missing';

/**
 * Finds directories below the target that are symbolic links or not directories at all.
 *
 * @remarks
 * Writing through such a parent could land outside the target, or fail late. The target itself is
 * not checked, so a target that is a symbolic link to a directory stays allowed. The walk for each
 * file stops at the first missing directory, since nothing below it exists yet.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param files - Relative file paths that would be created.
 * @returns Offending directories, relative to `targetDir`, using forward slashes.
 * @throws Any file system error other than "not found".
 */
const findUnsafeParents = async (
    targetDir: string,
    files: readonly string[],
): Promise<Set<string>> => {
    const unsafe = new Set<string>();
    const checked = new Set<string>();
    for (const file of files) {
        const segments = path.posix.dirname(file).split('/');
        let relative = '';
        for (const segment of segments) {
            if (segment === '.') {
                break;
            }
            relative = relative === '' ? segment : `${relative}/${segment}`;
            if (unsafe.has(relative)) {
                break;
            }
            if (checked.has(relative)) {
                continue;
            }
            checked.add(relative);
            const kind = await classifyPath(path.join(targetDir, relative));
            if (kind === 'other') {
                unsafe.add(relative);
            }
            if (kind !== 'directory') {
                break;
            }
        }
    }
    return unsafe;
};

/**
 * What {@link planProject} worked out: where the project goes and the files it would contain.
 *
 * @internal
 */
export interface IScaffoldPlan {
    /** Absolute path of the project directory. */
    readonly targetDir: string;
    /** Files that would be created, with paths relative to `targetDir`. */
    readonly files: readonly IGeneratedFile[];
}

/**
 * Fails if the project directory is a symbolic link that leads nowhere, which cannot be written to.
 *
 * @param targetDir - Absolute path of the project directory.
 * @throws {@link OptionsError} If its target is missing, or it leads back to itself.
 * @throws Any other file system error.
 */
async function assertNotBrokenLink(targetDir: string): Promise<void> {
    try {
        await stat(targetDir);
    } catch (error: unknown) {
        const isLoop = isRecord(error) && error['code'] === 'ELOOP';
        if (isLoop || (isMissingPathError(error) && (await exists(targetDir)))) {
            throw new OptionsError(
                `${targetDir} is a symbolic link that leads nowhere. Remove the link, or choose another folder.`,
            );
        }
        if (!isMissingPathError(error)) {
            throw error;
        }
    }
}

/**
 * Works out what {@link scaffoldProject} would create, after checking for conflicts, without
 * writing anything.
 *
 * @remarks
 * Every target file, and any existing `playwright.config.*` file of any extension, is checked.
 * So is every parent directory below the target: a symbolic link or a non-directory there is a
 * conflict, because writing through it could escape the target. This is the single source of truth for
 * conflict detection, used by both a real run and a dry run.
 *
 * @param options - Validated options, for example from {@link resolveOptions}.
 * @returns The directory and the files that would be written.
 * @throws {@link ConflictError} If any file that would be created already exists.
 * @throws {@link OptionsError} If the directory is a symbolic link that leads nowhere.
 *
 * @internal
 */
export async function planProject(options: IScaffoldOptions): Promise<IScaffoldPlan> {
    const targetDir = path.resolve(options.targetDir);
    await assertNotBrokenLink(targetDir);
    const files = await renderProject({ ...options, targetDir });

    // Check our own files plus any Playwright config, even one with a different extension.
    await assertNoConflicts(
        targetDir,
        [
            ...files.map((file) => file.path),
            ...PLAYWRIGHT_CONFIG_NAMES,
            // ESLint reads one config only, so another name would leave the new one unused.
            ...(options.lint === undefined ? [] : ESLINT_CONFIG_NAMES),
        ],
        (await exists(path.join(targetDir, 'package.json'))) ? EXISTING_PROJECT_ADVICE : undefined,
    );
    return { targetDir, files };
}

/**
 * Fails if anything that would be written is already there.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param paths - Paths that must be free, relative to `targetDir`.
 * @param advice - What the error suggests, instead of the default for a new project.
 * @throws {@link ConflictError} If a path exists, or a directory on the way to one is a symbolic
 * link or not a directory.
 * @throws Any file system error other than "not found".
 *
 * @internal
 */
export async function assertNoConflicts(
    targetDir: string,
    paths: readonly string[],
    advice?: string,
): Promise<void> {
    const candidates = new Set(paths);
    const unsafeParents = await findUnsafeParents(targetDir, [...candidates]);
    const conflicts: string[] = [...unsafeParents];
    for (const relative of candidates) {
        // Anything below an unsafe parent is already reported through that parent.
        if ([...unsafeParents].some((parent) => relative.startsWith(`${parent}/`))) {
            continue;
        }
        if (await exists(path.join(targetDir, relative))) {
            conflicts.push(relative);
        }
    }
    if (conflicts.length > 0) {
        throw new ConflictError(targetDir, conflicts, advice, unsafeParents);
    }
}

/**
 * Lists the directories that have to be created for a directory to exist.
 *
 * @remarks
 * `mkdir` reports the first directory that it created, but the form of that path can differ between
 * operating systems, so it cannot be compared with one built here.
 *
 * @param directory - Absolute path of the directory that is needed.
 * @returns The directory and its parents, as far as they are missing, deepest first.
 * @throws Any file system error other than "not found".
 */
const missingDirectories = async (directory: string): Promise<string[]> => {
    const missing: string[] = [];
    let dir = directory;
    // The root of a drive that does not exist is its own parent, which ends the walk.
    while (!missing.includes(dir) && !(await exists(dir))) {
        missing.push(dir);
        dir = path.dirname(dir);
    }
    return missing;
};

/**
 * Undoes a partial scaffold on a best-effort basis.
 *
 * @remarks
 * Removes the given files, then the given directories, deepest first, but only if they are empty.
 * Failures are ignored so that they cannot hide the error that triggered the rollback.
 *
 * @param files - Absolute paths of files this run created.
 * @param dirs - Absolute paths of directories this run created.
 */
const rollback = async (files: readonly string[], dirs: ReadonlySet<string>): Promise<void> => {
    for (const file of files) {
        await unlink(file).catch(() => undefined);
    }
    const deepestFirst = [...dirs].sort((a, b) => b.length - a.length);
    for (const dir of deepestFirst) {
        // rmdir refuses a non-empty directory, which is exactly the safety wanted here.
        await rmdir(dir).catch(() => undefined);
    }
};

/**
 * Writes the starter project to disk without overwriting anything.
 *
 * @remarks
 * The operation is all-or-nothing with respect to conflicts: every target file, and any existing
 * `playwright.config.*` file of any extension, is checked before the first write. Re-running
 * against a directory that already holds a scaffold therefore fails safely and changes nothing.
 * Missing directories are created. If a write fails part-way, the files this run created and the
 * directories it created that are still empty are removed again, and the original error is
 * rethrown. Anything that existed beforehand is never removed.
 *
 * @example
 * ```ts
 * const options = resolveOptions({ targetDir: 'my-tests' });
 * const { files } = await scaffoldProject(options);
 * ```
 *
 * @param options - Validated options, for example from {@link resolveOptions}.
 * @returns The directory and the files that were written.
 * @throws {@link ConflictError} If any file that would be created already exists.
 *
 * @internal
 */
export async function scaffoldProject(options: IScaffoldOptions): Promise<IScaffoldResult> {
    return writeFiles(await planProject(options));
}

/**
 * Writes planned files without overwriting anything, removing them again if one of them fails.
 *
 * @param plan - The files and where they go, already checked by {@link assertNoConflicts}.
 * @returns The directory and the files that were written.
 * @throws Any file system error, after what this call created has been removed.
 *
 * @internal
 */
export async function writeFiles(plan: IScaffoldPlan): Promise<IScaffoldResult> {
    const { targetDir, files } = plan;
    // Only what this run itself creates is recorded, so that cleanup never touches anything else.
    const createdFiles: string[] = [];
    const createdDirs = new Set<string>();
    try {
        for (const file of files) {
            const destination = path.join(targetDir, file.path);
            const parent = path.dirname(destination);
            const missing = await missingDirectories(parent);
            await mkdir(parent, { recursive: true });
            missing.forEach((dir) => createdDirs.add(dir));
            // "wx" fails instead of overwriting, guarding against races after the check above.
            const handle = await open(destination, 'wx');
            // Recorded once created, so that a write which fails part-way is rolled back too.
            createdFiles.push(destination);
            try {
                await writeFile(handle, file.content);
            } finally {
                await handle.close();
            }
        }
    } catch (error: unknown) {
        await rollback(createdFiles, createdDirs);
        throw error;
    }
    return { targetDir, files: files.map((file) => file.path) };
}
