// Finds the folder in which `add` puts new files, so that Playwright runs the new specs at once.

import { messageOf } from '../../../lib/values/index.ts';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { loadTestDir } from '../../../generate/index.ts';
import { LOGGER } from '../../../log/index.ts';
import { DEFAULT_TESTS_DIR } from '../../options.ts';

/** The logger for finding the folder. */
const LOG = LOGGER.child('tests-folder');

/**
 * Where new files go.
 *
 * @internal
 */
export interface ITestsFolder {
    /** The folder, relative to the project root and with forward slashes. */
    readonly folder: string;
    /** Whether the `testDir` is the whole project, which has tests outside {@link folder} then. */
    readonly isProject?: boolean;
    /** Why it is not inside the `testDir` of the config, for the user to read. */
    readonly problem?: string;
}

/** A line of a config with a plain `testDir`, unless it is a comment. */
const PLAIN_TEST_DIR = /^(?!\s*(?:\/\/|\*)).*?\btestDir:\s*(['"`])([^'"`$]+)\1/mu;

/**
 * Folders that hold an app's own source. New files get a folder of their own there, because a
 * framework can give files in one a meaning, as Next.js does with `src/pages`.
 */
const SOURCE_FOLDER = /(?:^|\/)(?:app|src)$/u;

/**
 * Reads the `testDir` of a config. A config that does not load, such as one whose packages are not
 * installed yet, is searched as text.
 *
 * @param file - The config's absolute path.
 * @returns The absolute folder, or `undefined` when it cannot be read.
 */
async function testDirIn(file: string): Promise<string | undefined> {
    try {
        return await loadTestDir(file);
    } catch (error: unknown) {
        LOG.debug(messageOf(error));
    }
    const text = await readFile(file, 'utf8').catch(() => '');
    const plain = PLAIN_TEST_DIR.exec(text)?.[2];
    return plain === undefined ? undefined : path.resolve(path.dirname(file), plain);
}

/**
 * Tells whether one folder is another, or is inside it.
 *
 * @param parent - The absolute outer folder.
 * @param child - The absolute folder that may be inside.
 * @returns `true` if it is.
 */
function contains(parent: string, child: string): boolean {
    const relative = path.relative(parent, child);
    return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..';
}

/**
 * Finds the folder for new files.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param config - The project's Playwright config, relative to `targetDir`, if it has one.
 * @returns The `testDir` of the config, or a folder in it when that holds more than tests. It is
 * `tests` when the config's folder cannot be used.
 *
 * @internal
 */
export async function findTestsFolder(
    targetDir: string,
    config: string | undefined,
): Promise<ITestsFolder> {
    if (config === undefined) {
        return { folder: DEFAULT_TESTS_DIR };
    }
    const testDir = await testDirIn(path.resolve(targetDir, config));
    if (testDir === undefined) {
        return {
            folder: DEFAULT_TESTS_DIR,
            problem: `The testDir of ${config} could not be read, so ${DEFAULT_TESTS_DIR}/ is used.`,
        };
    }
    // A config that uses its own location, as in `import.meta.dirname`, gives the real path.
    const roots = [targetDir, await realpath(targetDir)];
    if (roots.some((root) => contains(testDir, root))) {
        return { folder: DEFAULT_TESTS_DIR, isProject: true };
    }
    const root = roots.find((candidate) => contains(candidate, testDir));
    if (root === undefined) {
        return {
            folder: DEFAULT_TESTS_DIR,
            problem: `The testDir of ${config} is outside this project, so ${DEFAULT_TESTS_DIR}/ is used.`,
        };
    }
    const folder = path.relative(root, testDir).split(path.sep).join('/');
    return { folder: SOURCE_FOLDER.test(folder) ? `${folder}/${DEFAULT_TESTS_DIR}` : folder };
}
