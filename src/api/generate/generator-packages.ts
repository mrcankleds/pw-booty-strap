// Checks that the packages only `generate-api` needs are installed, and says how to install them.
// They are optional peers, so that projects which never generate do not download them.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRecord } from '../../lib/values/index.ts';
import { commandText } from '../../lib/process/index.ts';
import { addExactCommand, packageManagerOf } from '../../scaffold/install/index.ts';
import {
    GENERATOR_PACKAGES,
    ownManifest,
    type TGeneratorPackage,
} from '../../scaffold/templates.ts';

/**
 * Everything that generation imports and a project may lack. Zod is here too, although the
 * generated code and the tests need it as well.
 *
 * @internal
 */
export const NEEDED_PACKAGES = [...GENERATOR_PACKAGES, 'zod'] as const;

/**
 * The name of a package that generation imports.
 *
 * @internal
 */
export type TNeededPackage = TGeneratorPackage | 'zod';

/**
 * Whether this package can import another one.
 *
 * @param name - The package's name.
 * @returns `true` when the name resolves from this file, which is where it is imported from.
 */
function isInstalled(name: string): boolean {
    try {
        import.meta.resolve(name);
        return true;
    } catch {
        return false;
    }
}

/**
 * Lists the packages that generation needs but cannot import.
 *
 * @param installed - Tells whether a package can be imported. Replaced in tests.
 * @returns The names of the missing packages, or an empty list when generation can run.
 *
 * @internal
 */
export function uninstalledGeneratorPackages(
    installed: (name: string) => boolean = isInstalled,
): readonly TNeededPackage[] {
    return NEEDED_PACKAGES.filter((name) => !installed(name));
}

/**
 * Explains that packages are missing and gives the command that installs them.
 *
 * @param missing - The missing packages, from {@link uninstalledGeneratorPackages}.
 * @param cwd - The project root, whose package manager the command is for.
 * @returns The message to show.
 * @throws `Error` If this package's own `package.json` is unreadable or incomplete.
 *
 * @internal
 */
export async function missingPackagesMessage(
    missing: readonly TNeededPackage[],
    cwd: string,
): Promise<string> {
    const { generatorVersions, zodRange } = await ownManifest();
    const command = addExactCommand(
        packageManagerOf(cwd),
        missing.map((name) => [name, name === 'zod' ? zodRange : generatorVersions[name]]),
    );
    return `generate-api needs packages that are not installed: ${missing.join(', ')}.\nInstall them, then run it again:\n  ${commandText(command)}`;
}

/**
 * Explains that a project with a GraphQL API needs `graphql`, when it is not installed.
 *
 * @param cwd - The project root, whose package manager the command is for.
 * @param installed - Tells whether a package can be imported. Replaced in tests.
 * @returns The message to show, or `undefined` when it is installed.
 * @throws `Error` If this package's own `package.json` is unreadable or incomplete.
 *
 * @internal
 */
export async function missingGraphqlMessage(
    cwd: string,
    installed: (name: string) => boolean = isInstalled,
): Promise<string | undefined> {
    if (installed('graphql')) {
        return undefined;
    }
    const { graphqlRange } = await ownManifest();
    const command = addExactCommand(packageManagerOf(cwd), [['graphql', graphqlRange]]);
    return `A GraphQL API needs the package graphql, which is not installed.\nInstall it, then run generate-api again:\n  ${commandText(command)}`;
}

/**
 * Reads the version of a generator package that this package would import.
 *
 * @param name - The package's name.
 * @returns Its version, or `undefined` when its `package.json` cannot be found or read.
 */
function installedVersion(name: TGeneratorPackage): string | undefined {
    try {
        let folder = dirname(fileURLToPath(import.meta.resolve(name)));
        // The entry file is some folders below the package's root.
        while (folder !== dirname(folder)) {
            const manifest = readManifest(join(folder, 'package.json'));
            if (manifest?.['name'] === name) {
                const { version } = manifest;
                return typeof version === 'string' ? version : undefined;
            }
            folder = dirname(folder);
        }
    } catch {
        // Not resolvable: reported by `uninstalledGeneratorPackages`.
    }
    return undefined;
}

/**
 * Reads a `package.json`, if there is one.
 *
 * @param file - Its path.
 * @returns The parsed object, or `undefined` when it is missing or not a JSON object.
 */
function readManifest(file: string): Record<string, unknown> | undefined {
    try {
        const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'));
        return isRecord(manifest) ? manifest : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Explains that generator packages are installed at versions this release was not tested with.
 *
 * @remarks
 * They are pinned prereleases, so another version can generate different code. Only npm refuses to
 * install a mismatch; other package managers warn at most.
 *
 * @param cwd - The project root, whose package manager the command is for.
 * @param versionOf - Reads a package's installed version. Replaced in tests.
 * @returns The message to show, or `undefined` when every readable version is the pinned one.
 * @throws `Error` If this package's own `package.json` is unreadable or incomplete.
 *
 * @internal
 */
export async function differentVersionsMessage(
    cwd: string,
    versionOf: (name: TGeneratorPackage) => string | undefined = installedVersion,
): Promise<string | undefined> {
    const { generatorVersions } = await ownManifest();
    const different = GENERATOR_PACKAGES.flatMap((name) => {
        const installed = versionOf(name);
        const pinned = generatorVersions[name];
        return installed === undefined || installed === pinned ? [] : [{ name, installed, pinned }];
    });
    if (different.length === 0) {
        return undefined;
    }
    const list = different.map(
        ({ name, installed, pinned }) => `  ${name} ${installed} (needs ${pinned})`,
    );
    const command = addExactCommand(
        packageManagerOf(cwd),
        different.map(({ name, pinned }) => [name, pinned]),
    );
    return `this release was not tested with the installed generator packages:\n${list.join('\n')}\nThe generated code may be wrong. To install the right versions:\n  ${commandText(command)}`;
}
