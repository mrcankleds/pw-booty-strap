// The one test for "that file or folder does not exist".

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
