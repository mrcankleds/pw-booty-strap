// Finds the `package.json` that a folder uses: its own, or that of the monorepo it belongs to.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isMissingPathError } from '../lib/missing-path.ts';
import { PLAYWRIGHT_CONFIG_NAMES } from '../lib/playwright-config-names.ts';
import { OptionsError } from './options.ts';
import { exists } from './scaffold.ts';

/**
 * A project that a layer is added to.
 *
 * @internal
 */
export interface IExistingProject {
    /** The parsed `package.json`. */
    readonly manifest: unknown;
    /** The absolute folder of that `package.json`: the project's, or the nearest one above it. */
    readonly manifestDir: string;
}

/** Files that show that a folder without a `package.json` is a project. Nx writes the first. */
const PROJECT_FILES = ['project.json', ...PLAYWRIGHT_CONFIG_NAMES] as const;

/**
 * Reads a file of the existing project, if it is there.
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

/**
 * Finds the nearest `package.json`.
 *
 * @param folder - The absolute folder to start in.
 * @returns Its folder and text, or `undefined` if no folder up to the root has one.
 */
async function nearestManifest(
    folder: string,
): Promise<{ readonly directory: string; readonly text: string } | undefined> {
    const text = await readIfPresent(path.join(folder, 'package.json'));
    if (text !== undefined) {
        return { directory: folder, text };
    }
    const parent = path.dirname(folder);
    return parent === folder ? undefined : nearestManifest(parent);
}

/**
 * Tells whether a folder is a project, although it has no `package.json`.
 *
 * @param folder - The absolute folder.
 * @returns `true` if it has one of {@link PROJECT_FILES}.
 */
async function isProjectFolder(folder: string): Promise<boolean> {
    const found = await Promise.all(
        PROJECT_FILES.map(async (name) => await exists(path.join(folder, name))),
    );
    return found.includes(true);
}

/**
 * Reads the `package.json` of the project being added to.
 *
 * @param targetDir - Absolute path of the project directory.
 * @returns The parsed manifest and its folder.
 * @throws {@link OptionsError} If there is none, the folder is not a project, or the file is not
 * valid JSON.
 *
 * @internal
 */
export async function findExistingProject(targetDir: string): Promise<IExistingProject> {
    const nearest = await nearestManifest(targetDir);
    if (nearest === undefined) {
        throw new OptionsError(
            `There is no package.json in ${targetDir}, and add only extends an existing project.\nTo create a new one, run: pw-booty-strap <directory>`,
        );
    }
    const { directory, text } = nearest;
    // A mistyped folder must not become a project of the monorepo around it.
    if (directory !== targetDir && !(await isProjectFolder(targetDir))) {
        throw new OptionsError(
            `There is no package.json in ${targetDir}. To use the one in ${directory}, the folder needs a playwright.config.ts or a project.json.\nTo create a new project, run: pw-booty-strap <directory>`,
        );
    }
    try {
        const manifest: unknown = JSON.parse(text);
        return { manifest, manifestDir: directory };
    } catch {
        throw new OptionsError(`The package.json in ${directory} is not valid JSON. Fix it first.`);
    }
}
