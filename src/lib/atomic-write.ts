// Writes files so that a failure never leaves a half-written or lost file.

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { retryTransientFs } from './transient-fs.ts';

/**
 * Options for {@link writeFileAtomic}.
 *
 * @public
 */
export interface IAtomicWriteOptions {
    /** The file mode for the new file, for example `0o600`. Defaults to the process umask. */
    readonly mode?: number;
}

/**
 * Writes a file atomically, creating its folders as needed.
 *
 * @remarks
 * The content goes to a uniquely named temporary file in the same directory, which then replaces
 * the target by rename. If anything fails the temporary file is removed and the target is left as
 * it was.
 *
 * @param path - The absolute path.
 * @param content - The new content.
 * @param options - See {@link IAtomicWriteOptions}.
 */
export async function writeFileAtomic(
    path: string,
    content: string,
    options: IAtomicWriteOptions = {},
): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.${String(process.pid)}.${randomUUID()}.tmp`;
    try {
        await writeFile(
            temporary,
            content,
            options.mode === undefined ? undefined : { mode: options.mode },
        );
        await retryTransientFs(async () => rename(temporary, path));
    } catch (error: unknown) {
        await rm(temporary, { force: true });
        throw error;
    }
}

/**
 * Writes a file atomically, but only when its content differs.
 *
 * @param path - The absolute path.
 * @param content - The new content.
 * @param options - See {@link IAtomicWriteOptions}.
 * @returns `true` when the file was written.
 */
export async function writeFileAtomicIfChanged(
    path: string,
    content: string,
    options: IAtomicWriteOptions = {},
): Promise<boolean> {
    const current = existsSync(path) ? await readFile(path, 'utf8') : undefined;
    if (current === content) {
        return false;
    }
    await writeFileAtomic(path, content, options);
    return true;
}
