// Stops a login with a wrong password from being tried again by every test.

import { readFile, rm, stat } from 'node:fs/promises';
import { writeFileAtomic } from '../../lib/files/index.ts';
import { isRecord } from '../../lib/values/index.ts';

/** How often a login may fail in one run. Sites often lock an account after five failures. */
const MOST_FAILURES = 3;

/** How long, in milliseconds, failures count. A run in UI mode can go on for hours. */
const FAILURES_COUNT_FOR = 300_000;

/** What the file remembers of the logins that failed. */
interface IFailures {
    /** The process that started the workers, which stands for the run. */
    readonly runner: number;
    /** How often the login has failed. */
    readonly count: number;
    /** The last error, which holds nothing that the login typed. */
    readonly message: string;
}

/**
 * Whether the content of a file is what {@link limitFailures} writes.
 *
 * @param value - The parsed content.
 * @returns Whether it holds failures.
 */
function isFailures(value: unknown): value is IFailures {
    return (
        isRecord(value) &&
        typeof value['runner'] === 'number' &&
        typeof value['count'] === 'number' &&
        typeof value['message'] === 'string'
    );
}

/**
 * Reads what this run remembers.
 *
 * @param file - The file.
 * @param now - The current time in epoch milliseconds.
 * @returns The number of failures and the last error.
 */
async function failuresIn(
    file: string,
    now: number,
): Promise<Pick<IFailures, 'count' | 'message'>> {
    try {
        const { mtimeMs } = await stat(file);
        const failures: unknown = JSON.parse(await readFile(file, 'utf8'));
        const isRecent = now - mtimeMs < FAILURES_COUNT_FOR;
        if (isFailures(failures) && failures.runner === process.ppid && isRecent) {
            return failures;
        }
    } catch {
        // Missing or unreadable, so nothing is remembered.
    }
    return { count: 0, message: '' };
}

/**
 * Logs in, unless that has failed too often in this run. The caller holds the lock of the login.
 *
 * @param file - Where failures are remembered. It belongs to one login with one set of inputs, so a
 *   corrected password starts again.
 * @param clock - The clock in epoch milliseconds.
 * @param logIn - Logs in. Its error must not hold what the login typed.
 * @returns What logging in gave.
 * @throws Whatever `logIn` throws, or an `Error` with the last failure when there were too many.
 *
 * @internal
 */
export async function limitFailures(
    file: string,
    clock: () => number,
    logIn: () => Promise<string>,
): Promise<string> {
    const { count, message: last } = await failuresIn(file, clock());
    if (count >= MOST_FAILURES) {
        throw new Error(
            `${last}\nIt has failed ${String(count)} times in this run, so it was not tried again: ` +
                'the site might lock the account.',
        );
    }
    try {
        const state = await logIn();
        await rm(file, { force: true });
        return state;
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        const failures: IFailures = { runner: process.ppid, count: count + 1, message };
        await writeFileAtomic(file, JSON.stringify(failures), { mode: 0o600 });
        throw error;
    }
}
