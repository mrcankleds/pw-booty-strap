// Files that may not exist: the one test for that error, and a read that allows for it.

import { readFile } from 'node:fs/promises';
import { isRecord } from '../values/index.ts';

/**
 * Reports whether a file system operation failed because the path does not exist.
 *
 * @param error - The caught value.
 * @returns `true` for an error whose code is `ENOENT`.
 *
 * @internal
 */
export function isMissingPathError(error: unknown): boolean {
    return isRecord(error) && error['code'] === 'ENOENT';
}

/**
 * Reads a text file, if it is there.
 *
 * @param file - The file's path.
 * @returns Its contents, or `undefined` if it does not exist.
 * @throws Any other file system error.
 *
 * @internal
 */
export async function readIfPresent(file: string): Promise<string | undefined> {
    try {
        return await readFile(file, 'utf8');
    } catch (error: unknown) {
        if (isMissingPathError(error)) {
            return undefined;
        }
        throw error;
    }
}
