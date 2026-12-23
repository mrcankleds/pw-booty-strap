// Keeps writes inside the folder that they were meant for, physically as well as by name.

import { lstat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isMissingPathError } from './missing-path.ts';

/**
 * Reports whether a path is a directory or something below it, comparing the paths as written.
 *
 * @param directory - The containing directory.
 * @param path - The path to test.
 * @returns `true` when `path` is `directory` or below it.
 *
 * @internal
 */
export function isInside(directory: string, path: string): boolean {
    const outside = relative(directory, path);
    return outside !== '..' && !outside.startsWith(`..${sep}`) && !isAbsolute(outside);
}

/**
 * Checks that writing to a path cannot land outside a root through a symbolic link.
 *
 * @remarks
 * Every component below the root that exists is examined, including the last one and links whose
 * target is missing. Windows junctions count as links. The root itself is trusted, so it may be a
 * link. This is a check before writing, not a defence against a process that swaps a directory for
 * a link while the write is running.
 *
 * @param root - The absolute folder that writes must stay in.
 * @param path - The path to be written, absolute or relative to the root.
 * @throws An `Error` when the path is outside the root or passes through a symbolic link, or when
 *   the file system cannot be read. A path that does not exist yet is fine.
 *
 * @internal
 */
export async function assertWritablePath(root: string, path: string): Promise<void> {
    const target = resolve(root, path);
    if (!isInside(root, target)) {
        throw new Error(`Refusing to write to "${target}", which is outside "${root}".`);
    }
    let current = root;
    for (const segment of relative(root, target).split(sep)) {
        current = join(current, segment);
        if (current === root) {
            continue;
        }
        try {
            if ((await lstat(current)).isSymbolicLink()) {
                throw new Error(
                    `Refusing to write through the symbolic link "${relative(root, current)}" ` +
                        `in "${root}", because it could lead outside it. Replace the link with a ` +
                        'real file or folder, or configure a path that has no links.',
                );
            }
        } catch (error: unknown) {
            if (isMissingPathError(error)) {
                return;
            }
            throw error;
        }
    }
}
