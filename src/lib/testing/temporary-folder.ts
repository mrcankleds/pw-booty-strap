// Creates the folders that unit tests work in, and deletes them after the last test.

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from './remove-folder.ts';

/** What to delete after the last test. */
const FOLDERS: string[] = [];

/**
 * Creates an empty folder with a name of its own.
 *
 * @remarks
 * `preload.ts` deletes it after the last test of the run. A test that needs it gone sooner calls
 * `removeFolder`.
 *
 * @param prefix - How the name starts. Spaces and symbols are allowed, to test such paths.
 * @returns The path, which goes through a symbolic link on macOS.
 *
 * @internal
 */
export async function temporaryFolder(prefix: string): Promise<string> {
    const folder = await mkdtemp(join(tmpdir(), prefix));
    FOLDERS.push(folder);
    return folder;
}

/**
 * Deletes every folder that `temporaryFolder` created.
 *
 * @throws The error of a folder that stays in use.
 *
 * @internal
 */
export async function removeTemporaryFolders(): Promise<void> {
    await Promise.all(FOLDERS.splice(0).map(async (folder) => removeFolder(folder)));
}
