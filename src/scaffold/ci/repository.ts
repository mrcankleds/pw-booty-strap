// Finds the Git repository of a project, and the workflows in it.

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { isMissingPathError } from '../../lib/files/index.ts';

/** Where GitHub looks for workflows, from the root of the repository. */
export const WORKFLOWS_FOLDER = '.github/workflows';

/**
 * Finds the root of the Git repository that a folder is in.
 *
 * @param folder - The absolute folder to start in.
 * @returns The root, or `undefined` outside a repository.
 *
 * @internal
 */
export function repositoryRoot(folder: string): string | undefined {
    if (existsSync(path.join(folder, '.git'))) {
        return folder;
    }
    const parent = path.dirname(folder);
    return parent === folder ? undefined : repositoryRoot(parent);
}

/**
 * Finds a workflow that runs the Playwright tests of a project already.
 *
 * @param root - The absolute root of the repository.
 * @param folder - The project's folder from there, or `.`. The workflow of a project below the root
 * has to name it, because others in the repository can have Playwright tests too.
 * @returns Its path from the root, or `undefined` if there is none.
 * @throws Any file system error other than "not found".
 *
 * @internal
 */
export async function existingWorkflow(root: string, folder: string): Promise<string | undefined> {
    const directory = path.join(root, WORKFLOWS_FOLDER);
    const names = await readdir(directory).catch((error: unknown) => {
        if (isMissingPathError(error)) {
            return [];
        }
        throw error;
    });
    for (const name of names.filter((file) => /\.ya?ml$/u.test(file)).sort()) {
        const text = await readFile(path.join(directory, name), 'utf8');
        if (/playwright/iu.test(text) && (folder === '.' || text.includes(folder))) {
            return `${WORKFLOWS_FOLDER}/${name}`;
        }
    }
    return undefined;
}

/**
 * Writes a folder as a workflow has it.
 *
 * @param root - The absolute root of the repository.
 * @param folder - The absolute folder.
 * @returns Its path from the root with forward slashes, or `.` for the root.
 *
 * @internal
 */
export const fromRoot = (root: string, folder: string): string =>
    path.relative(root, folder).split(path.sep).join('/') || '.';
