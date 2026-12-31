// Which package manager an existing project uses, and how to add packages with it.

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isRecord } from '../../lib/values/index.ts';
import type { TCommand } from './install.ts';
import { PACKAGE_MANAGER_COMMANDS, resolveOptions, type TPackageManager } from '../options.ts';

/** The lockfile names that show which package manager a project uses. */
const LOCKFILES: readonly (readonly [file: string, manager: TPackageManager])[] = [
    ['bun.lock', 'bun'],
    ['bun.lockb', 'bun'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['package-lock.json', 'npm'],
];

/**
 * A lockfile, which shows the package manager of a project.
 *
 * @internal
 */
export interface ILockfile {
    /** Its name. */
    readonly name: string;
    /** Its absolute folder. */
    readonly folder: string;
    /** The package manager that writes it. */
    readonly manager: TPackageManager;
}

/**
 * Finds the nearest lockfile.
 *
 * @param cwd - The project root.
 * @returns The one in the project or a folder above it, as in a monorepo, or `undefined`.
 *
 * @internal
 */
export function lockfileOf(cwd: string): ILockfile | undefined {
    const folder = resolve(cwd);
    const found = LOCKFILES.find(([file]) => existsSync(join(folder, file)));
    if (found !== undefined) {
        return { name: found[0], folder, manager: found[1] };
    }
    const parent = dirname(folder);
    return parent === folder ? undefined : lockfileOf(parent);
}

/**
 * Works out which package manager a project uses.
 *
 * @param cwd - The project root.
 * @returns The manager of the nearest lockfile. Without one, the manager that launched this process,
 * or npm.
 *
 * @internal
 */
export const packageManagerOf = (cwd: string): TPackageManager =>
    lockfileOf(cwd)?.manager ?? resolveOptions({ targetDir: cwd }).packageManager;

/**
 * Tells Yarn 2 and later from Yarn 1, whose flags differ.
 *
 * @param folder - The absolute folder of the root `package.json`.
 * @param manifest - That `package.json`, parsed.
 * @returns `true` for a project that uses a later version.
 *
 * @internal
 */
export const isLaterYarn = (folder: string, manifest: unknown): boolean =>
    existsSync(join(folder, '.yarnrc.yml')) ||
    (isRecord(manifest) && /^yarn@(?!1\.)/u.test(String(manifest['packageManager'])));

/**
 * Finds the flags without which a package manager refuses to add packages to a workspace's root.
 *
 * @param manager - The project's package manager.
 * @param folder - The absolute folder of the `package.json` to change.
 * @param manifest - That `package.json`, parsed.
 * @returns The flags, or none when the folder is not such a root.
 *
 * @internal
 */
export function workspaceRootFlags(
    manager: TPackageManager,
    folder: string,
    manifest: unknown,
): readonly string[] {
    if (manager === 'pnpm') {
        return existsSync(join(folder, 'pnpm-workspace.yaml')) ? ['--workspace-root'] : [];
    }
    if (manager !== 'yarn' || !isRecord(manifest) || manifest['workspaces'] === undefined) {
        return [];
    }
    // Only Yarn 1 asks for it. Later versions, which have one of these, do not know the flag.
    return isLaterYarn(folder, manifest) ? [] : ['--ignore-workspace-root-check'];
}

/**
 * Writes the command that adds development dependencies at exactly the versions given.
 *
 * @param manager - The project's package manager.
 * @param packages - Each package's name and version or range.
 * @param flags - More flags, such as those of {@link workspaceRootFlags}.
 * @returns The command, to run or to print with `commandText`.
 *
 * @internal
 */
export function addExactCommand(
    manager: TPackageManager,
    packages: readonly (readonly [name: string, range: string])[],
    flags: readonly string[] = [],
): TCommand {
    const words = packages.map(([name, range]) => `${name}@${range}`);
    return [...PACKAGE_MANAGER_COMMANDS[manager].addExact.split(' '), ...flags, ...words];
}
