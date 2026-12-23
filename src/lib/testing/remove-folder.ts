// Deletes the folders that tests and scripts work in, on every system.

import { rm } from 'node:fs/promises';
import { retryTransientFs } from '../transient-fs.ts';

/**
 * Deletes a folder and everything in it; does nothing if it is missing.
 *
 * @remarks
 * Windows can hold the files of a program for a moment after it exits, so one attempt can fail a
 * test that passed. `maxRetries` also covers a folder that Windows still reports as not empty.
 *
 * @param folder - The folder to delete.
 * @throws The error of the last attempt, when the folder stays in use.
 *
 * @internal
 */
export async function removeFolder(folder: string): Promise<void> {
    await retryTransientFs(async () => rm(folder, { recursive: true, force: true, maxRetries: 5 }));
}
