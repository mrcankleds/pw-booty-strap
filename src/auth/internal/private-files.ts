// File-system helpers shared by the token store and the storage-state cache: a private directory
// with a `.gitignore`, and files that are created whole or not at all.

import { randomUUID } from 'node:crypto';
import { chmod, link, mkdir, open, readdir, readFile, unlink } from 'node:fs/promises';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { isMissingPathError } from '../../lib/missing-path.ts';
import { retryTransientFs } from '../../lib/transient-fs.ts';
import { assertWritablePath, isInside } from '../../lib/write-path.ts';
import { DEFAULT_IDENTITIES_DIRECTORY, errorCode, sleep } from './shared.ts';

/** The ending of the temporary files that files are written to before they get their name. */
export const PENDING_SUFFIX = '.pending';

/** The `.gitignore` of a private directory, which keeps everything in it out of Git. */
const IGNORE_EVERYTHING = '*\n';

/** How often, and how many milliseconds apart, to look again at a `.gitignore` that has no text yet. */
const IGNORE_RETRY = { times: 50, delay: 20 } as const;

/** Files that the operating system drops into folders. They say nothing about who owns one. */
const SYSTEM_FILES: ReadonlySet<string> = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/** The entries that this module, the stores and the clean-up log create inside a private directory. */
const OWNED_ENTRIES: ReadonlySet<string> = new Set([
    '.gitignore',
    '.salt',
    'tokens',
    'state',
    'records',
]);

/**
 * Whether a file was added by the operating system. macOS also writes a `._` companion beside
 * each file on volumes such as FAT and exFAT.
 *
 * @param name - The file name.
 * @returns `true` for such a file.
 */
function isSystemFile(name: string): boolean {
    return SYSTEM_FILES.has(name) || name.startsWith('._');
}

/**
 * Whether a path is the current working directory or one of its ancestors.
 *
 * @param path - The absolute path.
 * @returns `true` when `process.cwd()` is the path or lies inside it.
 */
function isCwdOrAncestor(path: string): boolean {
    const toCwd = relative(path, process.cwd());
    return toCwd === '' || (!toCwd.startsWith('..') && !isAbsolute(toCwd));
}

/**
 * Lists a directory, or returns `undefined` when it does not exist.
 *
 * @param path - The directory.
 * @returns Its entry names, or `undefined`.
 *
 * @internal
 */
export async function listOrUndefined(path: string): Promise<string[] | undefined> {
    try {
        return await readdir(path);
    } catch (error) {
        if (isMissingPathError(error)) {
            return undefined;
        }
        throw error;
    }
}

/**
 * Whether a directory is empty or was created by this package.
 *
 * @param entries - The names in it, without those that the operating system added.
 * @returns `true` when it may be used.
 */
function isOwned(entries: readonly string[]): boolean {
    // Another process may be about to give its first file its name.
    const named = entries.filter((name) => !name.endsWith(PENDING_SUFFIX));
    return (
        named.length === 0 ||
        (named.includes('.gitignore') && named.every((name) => OWNED_ENTRIES.has(name)))
    );
}

/**
 * Makes sure that a private directory has the `.gitignore` that keeps what is saved there out of Git.
 *
 * @param root - The absolute directory, which exists.
 * @param directory - The directory as configured, for the message.
 * @throws Error when it has another `.gitignore`, which is left as it is.
 */
async function ignoreEverything(root: string, directory: string): Promise<void> {
    const file = join(root, '.gitignore');
    for (let attempt = 0; attempt < IGNORE_RETRY.times; attempt += 1) {
        if (await createExclusive(file, IGNORE_EVERYTHING)) {
            return;
        }
        const text = (await readOrUndefined(file))?.trim() ?? '';
        if (text === IGNORE_EVERYTHING.trim()) {
            return;
        }
        if (text !== '') {
            break;
        }
        // Without hard links, another process creates the file before it writes the text.
        await sleep(IGNORE_RETRY.delay);
    }
    throw new Error(
        `The .gitignore in the identities directory "${directory}" is not the one that ` +
            'pw-booty-strap writes, so saved logins and tokens could end up in Git. Choose a ' +
            'new folder, or make `*` the only line of that file.',
    );
}

/**
 * Creates a private (`0o700`) folder inside the identities directory, and a create-once
 * `.gitignore` containing `*` in the identities directory.
 *
 * @remarks
 * Permissions and the `.gitignore` are applied only to a directory that this package owns: one it
 * creates, an empty one, or one that already holds only its own entries, such as `.gitignore`, `.salt`
 * and `tokens`. Anything else, such as a project folder or one with another `.gitignore`,
 * is refused untouched. Files that the operating system adds, such as `.DS_Store`, are ignored.
 * The parent of the directory is created when it is missing, and is otherwise left exactly as it
 * is, so the directory can sit beside the files of others.
 *
 * The directory and its sub-folder are never symbolic links. Inside the working directory no
 * parent may be one either. Outside it the path is an explicit choice, so parents may be links,
 * as temporary folders are on macOS.
 *
 * @param directory - The identities directory.
 * @param folder - The sub-folder, such as `tokens` or `state`.
 * @param example - The directory that the message suggests instead of a wrong one.
 * @returns The path of the sub-folder.
 * @throws Error when the directory is the working directory or an ancestor of it, is reached
 *   through a symbolic link as described above, or exists, is not empty and is not one that this
 *   package created, or has a `.gitignore` with other content.
 */
export async function preparePrivateDirectory(
    directory: string,
    folder: string,
    example: string = DEFAULT_IDENTITIES_DIRECTORY,
): Promise<string> {
    const root = resolve(directory);
    if (isCwdOrAncestor(root)) {
        throw new Error(
            `The identities directory "${directory}" is the working directory or one of its ` +
                `parents. Use a dedicated folder such as "${example}".`,
        );
    }
    const cwd = process.cwd();
    await assertWritablePath(isInside(cwd, root) ? cwd : dirname(root), join(root, folder));
    const existing = (await listOrUndefined(root))?.filter((name) => !isSystemFile(name));
    if (existing !== undefined && !isOwned(existing)) {
        throw new Error(
            `The identities directory "${directory}" already exists and was not created by ` +
                'pw-booty-strap. Choose a new or empty folder, or remove its contents.',
        );
    }
    // The marker goes in before any sub-folder, so that a process racing this one sees either an
    // empty folder or one that already carries it.
    await mkdir(root, { recursive: true, mode: 0o700 });
    await ignoreEverything(root, directory);
    await chmod(root, 0o700);
    const target = join(root, folder);
    await mkdir(target, { recursive: true, mode: 0o700 });
    await chmod(target, 0o700);
    return target;
}

/**
 * Reads a file's text, or `undefined` when it cannot be read.
 *
 * @param path - The file.
 * @returns Its text, or `undefined`.
 *
 * @internal
 */
export async function readOrUndefined(path: string): Promise<string | undefined> {
    try {
        return await retryTransientFs(async () => readFile(path, 'utf8'));
    } catch {
        return undefined;
    }
}

/**
 * Creates and writes a file that must not exist yet. It has its name before it has its content.
 *
 * @param path - The file.
 * @param text - Its content.
 * @throws Error with the code `EEXIST` when the file already exists, or when it cannot be written.
 */
async function writeNewFile(path: string, text: string): Promise<void> {
    const handle = await retryTransientFs(async () => open(path, 'wx', 0o600));
    try {
        await handle.writeFile(text);
    } finally {
        await handle.close();
    }
}

/**
 * Removes a file, ignoring every failure (it may already be gone).
 *
 * @param path - The file.
 *
 * @internal
 */
export async function removeQuietly(path: string): Promise<void> {
    try {
        await retryTransientFs(async () => unlink(path));
    } catch {
        // Already removed, or not ours to remove.
    }
}

/**
 * Creates a file that must not exist yet, complete from the moment it has its name.
 *
 * @remarks
 * The text goes to a temporary file in the same folder, which is then hard-linked to the path, so
 * a process that is killed never leaves an empty or half-written file. Some file systems have no
 * hard links (FAT, exFAT and some network and container mounts). There, whatever error the link
 * gives, the file is created directly instead: a process killed between creating and writing it
 * then leaves a file that is empty or incomplete.
 *
 * @param path - The file.
 * @param text - Its content, which no other caller writes.
 * @returns `false` when the file already exists, or the temporary file was swept away first, so
 *   that the caller should try again.
 * @throws Error when the folder cannot be written to.
 *
 * @internal
 */
export async function createExclusive(path: string, text: string): Promise<boolean> {
    const pending = join(dirname(path), `${randomUUID()}${PENDING_SUFFIX}`);
    try {
        await writeNewFile(pending, text);
        try {
            await link(pending, path);
            return true;
        } catch (error) {
            // A network file system can report a failure for a link that it did make.
            if ((await readOrUndefined(path)) === text) {
                return true;
            }
            if (errorCode(error) === 'EEXIST' || isMissingPathError(error)) {
                return false;
            }
        }
    } finally {
        await removeQuietly(pending);
    }
    try {
        await writeNewFile(path, text);
        return true;
    } catch (error) {
        if (errorCode(error) === 'EEXIST') {
            return false;
        }
        throw error;
    }
}
