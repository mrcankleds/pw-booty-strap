// Which package manager an existing project uses, and how to add packages with it.

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isRecord } from '../lib/is-record.ts';
import { PACKAGE_MANAGER_COMMANDS, resolveOptions, type TPackageManager } from './options.ts';

/** The lockfile names that show which package manager a project uses. */
const LOCKFILES: readonly (readonly [file: string, manager: TPackageManager])[] = [
    ['bun.lock', 'bun'],
    ['bun.lockb', 'bun'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['package-lock.json', 'npm'],
];

/**
 * Works out which package manager a project uses.
 *
 * @param cwd - The project root.
 * @returns The manager of the nearest lockfile, in the project or a folder above it as in a
 * monorepo. Without one, the manager that launched this process, or npm.
 *
 * @internal
 */
export function packageManagerOf(cwd: string): TPackageManager {
    let directory = resolve(cwd);
    for (;;) {
        const folder = directory;
        const found = LOCKFILES.find(([file]) => existsSync(join(folder, file)));
        if (found !== undefined) {
            return found[1];
        }
        const parent = dirname(directory);
        if (parent === directory) {
            return resolveOptions({ targetDir: cwd }).packageManager;
        }
        directory = parent;
    }
}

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
    const isLater =
        existsSync(join(folder, '.yarnrc.yml')) ||
        /^yarn@(?!1\.)/u.test(String(manifest['packageManager']));
    return isLater ? [] : ['--ignore-workspace-root-check'];
}

/**
 * Writes the command that adds development dependencies at exactly the versions given.
 *
 * @param manager - The project's package manager.
 * @param packages - Each package's name and version or range.
 * @param flags - More flags, such as those of {@link workspaceRootFlags}.
 * @returns The command. A package whose range holds characters that a shell reads, such as `^`,
 * is put in double quotes, which every shell accepts.
 *
 * @internal
 */
export function addExactCommand(
    manager: TPackageManager,
    packages: readonly (readonly [name: string, range: string])[],
    flags: readonly string[] = [],
): string {
    const words = packages.map(([name, range]) => {
        const word = `${name}@${range}`;
        return /^[\w@./-]+$/u.test(word) ? word : `"${word}"`;
    });
    return [PACKAGE_MANAGER_COMMANDS[manager].addExact, ...flags, ...words].join(' ');
}
