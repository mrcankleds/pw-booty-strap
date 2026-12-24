// Makes tests in different workers take turns to change the one value that an endpoint holds.

import { join, resolve } from 'node:path';
import { acquireLock } from '../../../auth/internal/file-lock.ts';
import { preparePrivateDirectory } from '../../../auth/internal/private-files.ts';
import { LOGGER } from '../../../log/index.ts';
import { CLEAN_UP_DIRECTORY, RECORDS_FOLDER } from './CreationLog.ts';

/** After how long, in milliseconds, the lock of a worker that cannot be checked is taken over. */
const STALE_AFTER = 120_000;

/** How long, in milliseconds, to wait for the tests of other workers to finish with the value. */
const WAIT_TIMEOUT = 600_000;

/** After how long, in milliseconds, a wait is reported. Taking turns for a while is normal. */
const WARN_AFTER = 10_000;

/** The longest file name, without its ending. */
const LONGEST_NAME = 100;

/**
 * Waits until no other worker on this machine uses a value, then keeps the others out.
 *
 * @param slug - The API.
 * @param endpoint - The path of the endpoint that holds the value.
 * @returns A function that lets the next worker in.
 * @throws An `Error` when the value stays in use.
 *
 * @internal
 */
export async function lockValue(slug: string, endpoint: string): Promise<() => Promise<void>> {
    const folder = await preparePrivateDirectory(
        resolve(CLEAN_UP_DIRECTORY),
        RECORDS_FOLDER,
        CLEAN_UP_DIRECTORY,
        'clean-up directory',
    );
    // Two endpoints that get the same name only wait for each other.
    const name = `${slug}${endpoint}`.replaceAll(/[^\w-]+/gu, '-').slice(0, LONGEST_NAME);
    return acquireLock(join(folder, `${name}.lock`), {
        staleAfter: STALE_AFTER,
        timeout: WAIT_TIMEOUT,
        warnAfter: WARN_AFTER,
        clock: Date.now,
        log: LOGGER.child('clean-up'),
        label: `${slug} ${endpoint}`,
    });
}
