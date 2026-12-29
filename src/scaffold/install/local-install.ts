// The steps that install this package from a checkout, before the registry has it.

import { localPackageFor } from '../templates.ts';
import type { TCommand } from './install.ts';
import type { IScaffoldOptions } from '../options.ts';

/**
 * Works out the commands that make a project depend on this copy of the package.
 *
 * @param options - Validated options.
 * @returns The commands, to run in the project before installing, and a note to show after all the
 * steps. Both are empty when the project does not depend on this package, or this copy came from a
 * registry.
 * @throws `Error` If this package's `package.json` is unreadable or incomplete.
 *
 * @internal
 */
export async function localInstall(
    options: IScaffoldOptions,
): Promise<{ readonly steps: readonly TCommand[]; readonly note: string }> {
    const local = await localPackageFor(options);
    if (local === undefined) {
        return { steps: [], note: '' };
    }
    // A new name each time, because Yarn 1 serves a cached tarball for a name it has seen before.
    // The manifest is changed before installing, because `pnpm add` and `bun add` of a tarball
    // still look the existing dependency up in the registry.
    const tarball = `${local.name}-${Date.now()}.tgz`;
    return {
        steps: [
            ['npm', 'pack', local.directory, '--pack-destination', '.'],
            // Node renames the file, because no rename command works in every shell.
            ['node', '-e', `require('fs').renameSync('${local.tarball}', '${tarball}')`],
            ['npm', 'pkg', 'set', `devDependencies.${local.name}=file:./${tarball}`],
        ],
        note: `\nThis is a checkout of ${local.name}, so these steps install that copy. Keep the .tgz with the project.\n`,
    };
}
