// Has the project's own Playwright run one temporary test file, for the commands that look at pages.

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { runPlaywright } from '../../lib/process/index.ts';
import { PAGE_READER_FILE, PAGE_READING_ENV, type IPageReading } from '../../lib/settings/index.ts';
import { assertWritablePath } from '../../lib/files/index.ts';
import { LOGGER } from '../../log/index.ts';

/** The logger for what Playwright prints. */
const LOG = LOGGER.child('playwright');

/** A test file that exists only while a command runs. */
interface ITemporaryTest {
    /** The project root. */
    readonly cwd: string;
    /** The absolute folder for the file. */
    readonly folder: string;
    /** The Playwright config, relative to the root unless absolute. */
    readonly configFile: string;
    /** The Playwright project to run it in, or `undefined` for the first with UI tests. */
    readonly project: string | undefined;
    /** Whether to run the Playwright beside this package, for a folder without one. */
    readonly usesOwnPlaywright?: boolean;
    /**
     * Writes the file's content.
     *
     * @param results - The folder that the test writes what it finds to.
     */
    readonly render: (results: string) => string;
}

/**
 * Takes the first line of an error message, without the colours of a terminal.
 *
 * @param message - The message.
 * @returns The line.
 *
 * @internal
 */
export function firstLine(message: string): string {
    const plain = stripVTControlCharacters(message);
    return plain.split('\n').find((line) => line.trim() !== '') ?? plain;
}

/**
 * Reads a result.
 *
 * @typeParam TResult - Its type.
 * @param path - Its absolute path.
 * @returns The result, or `undefined` when Playwright did not get that far.
 *
 * @internal
 */
export async function readResult<TResult>(path: string): Promise<TResult | undefined> {
    // Written by `PageReader` of this same package.
    return existsSync(path) ? (JSON.parse(await readFile(path, 'utf8')) as TResult) : undefined;
}

/**
 * Runs a temporary test file, reads what it found, and deletes both.
 *
 * @typeParam TResult - What it found.
 * @param test - The file.
 * @param read - Reads the results, given their folder and what Playwright printed.
 * @returns What it found.
 * @throws An `Error` when the folder is outside the project or reached through a symbolic link, when
 *   Playwright is not installed, and whatever `read` throws.
 *
 * @internal
 */
export async function runTemporaryTest<TResult>(
    test: ITemporaryTest,
    read: (results: string, output: string) => Promise<TResult>,
): Promise<TResult> {
    const { cwd, folder, configFile, project, render, usesOwnPlaywright = false } = test;
    const results = await mkdtemp(join(tmpdir(), 'pw-booty-strap-pages-'));
    // A new name each time, so that no file of the user is in the way. It keeps the usual ending.
    const file = join(folder, `${randomUUID()}-${PAGE_READER_FILE}`);
    let isCreated = false;
    const reading: IPageReading = { file, results, project };
    try {
        await assertWritablePath(cwd, file);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, render(results), { encoding: 'utf8', flag: 'wx' });
        isCreated = true;
        const { output } = await runPlaywright({
            configFile,
            cwd,
            env: { [PAGE_READING_ENV]: JSON.stringify(reading) },
            isQuiet: true,
            usesOwnPlaywright,
        });
        LOG.debug(output);
        return await read(results, output);
    } finally {
        await rm(results, { recursive: true, force: true });
        if (isCreated) {
            await assertWritablePath(cwd, file);
            await rm(file, { force: true });
        }
    }
}
