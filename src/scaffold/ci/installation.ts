// Finds out how a build server installs the packages of a project.

import path from 'node:path';
import { isInside, readIfPresent } from '../../lib/files/index.ts';
import { isRecord } from '../../lib/values/index.ts';
import { LOGGER } from '../../log/index.ts';
import { isLaterYarn, lockfileOf } from '../install/index.ts';
import type { TPackageManager } from '../options.ts';
import { fromRoot } from './repository.ts';
import type { IWorkflowSettings } from './workflow.ts';

/** The logger for reading a `package.json`. */
const LOG = LOGGER.child('ci');

/** The pnpm version to install when nothing says which one the project uses. */
const PNPM_VERSION = '12';

/** The lockfile that each package manager writes. */
const LOCKFILE: Readonly<Record<TPackageManager, string>> = {
    bun: 'bun.lock',
    npm: 'package-lock.json',
    pnpm: 'pnpm-lock.yaml',
    yarn: 'yarn.lock',
};

/** The project that a workflow is for. */
interface ICiProject {
    /** Its absolute folder. */
    readonly targetDir: string;
    /** The absolute folder of its `package.json`. */
    readonly manifestDir: string;
    /** That `package.json`, parsed. */
    readonly manifest: unknown;
    /** Its package manager. */
    readonly packageManager: TPackageManager;
}

/** Where the packages of a project are installed. */
type TInstallation = Pick<
    IWorkflowSettings,
    'installFolder' | 'lockfile' | 'isLaterYarn' | 'pnpmVersion'
> & {
    /** Whether the lockfile is there. */
    readonly hasLockfile: boolean;
};

/**
 * Finds the pnpm version to install.
 *
 * @param manifest - The parsed `package.json` beside the lockfile.
 * @returns The version, or `undefined` when that file names one, which the action reads itself.
 */
function pnpmVersionFor(manifest: unknown): string | undefined {
    if (isRecord(manifest)) {
        const { packageManager, devEngines } = manifest;
        const engine = isRecord(devEngines) ? devEngines['packageManager'] : undefined;
        if (
            String(packageManager).startsWith('pnpm@') ||
            (isRecord(engine) && engine['name'] === 'pnpm' && engine['version'] !== undefined)
        ) {
            return undefined;
        }
    }
    // The version that runs this command, if pnpm does.
    return /^pnpm\/(\d+)/u.exec(process.env['npm_config_user_agent'] ?? '')?.[1] ?? PNPM_VERSION;
}

/**
 * Reads the `package.json` beside the lockfile, which can be above that of the project.
 *
 * @param project - The project.
 * @param folder - The absolute folder.
 * @returns It parsed, or `undefined` if there is none or it is no JSON.
 */
async function manifestIn(project: ICiProject, folder: string): Promise<unknown> {
    if (folder === project.manifestDir) {
        return project.manifest;
    }
    try {
        return JSON.parse((await readIfPresent(path.join(folder, 'package.json'))) ?? 'null');
    } catch (error: unknown) {
        LOG.debug(String(error));
        return undefined;
    }
}

/**
 * Finds out how to install the packages of a project.
 *
 * @param project - The project.
 * @param root - The absolute root of the repository.
 * @returns The folder, the lockfile and what the package manager needs.
 *
 * @internal
 */
export async function installationOf(project: ICiProject, root: string): Promise<TInstallation> {
    const { targetDir, packageManager } = project;
    const nearest = lockfileOf(targetDir);
    const lockfile =
        nearest?.manager === packageManager && isInside(root, nearest.folder) ? nearest : undefined;
    const folder = lockfile?.folder ?? project.manifestDir;
    const manifest = await manifestIn(project, folder);
    return {
        installFolder: fromRoot(root, folder),
        lockfile: lockfile?.name ?? LOCKFILE[packageManager],
        hasLockfile: lockfile !== undefined,
        isLaterYarn: packageManager === 'yarn' && isLaterYarn(folder, manifest),
        pnpmVersion: packageManager === 'pnpm' ? pnpmVersionFor(manifest) : undefined,
    };
}
