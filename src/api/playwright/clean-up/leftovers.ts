// Deletes what earlier runs left behind because they were stopped before they could.

import { messageOf } from '../../../lib/values/index.ts';
import { join, resolve } from 'node:path';
import { acquireLock } from '../../../auth/internal/file-lock.ts';
import { LOGGER } from '../../../log/index.ts';
import { CLEAN_UP_DIRECTORY, CreationLog, type ICreation } from './CreationLog.ts';
import {
    describeCreation,
    removeCreations,
    warnAboutLeft,
    type TRemoveItem,
} from './CreationTracker.ts';

/**
 * How long, in milliseconds, the clean-up of a test or of earlier runs may take.
 *
 * @internal
 */
export const CLEAN_UP_TIMEOUT = 60_000;

/**
 * What came of deleting leftovers.
 *
 * @internal
 */
interface IRemovedLeftovers {
    /** How many items are gone. */
    readonly deleted: number;
    /** A message for each item that may still be there. */
    readonly left: readonly string[];
    /** How many items wait for a later project of the command. */
    readonly later: number;
}

/**
 * Limits what a run deletes of the leftovers.
 *
 * @internal
 */
interface IRemovalLimits {
    /** When to stop, in epoch milliseconds. */
    readonly deadline?: number;
    /** Whether to leave an item, without a message, to a later project of the command. */
    readonly isForLater?: (creation: ICreation) => boolean;
}

/** After how long, in milliseconds, the lock of a worker that cannot be checked is taken over. */
const LOCK_STALE_AFTER = 120_000;

/** This process's log. A worker runs one test at a time, so its tests share it. */
let workerLog: Promise<CreationLog> | undefined;

/**
 * Returns the clean-up directory of the project that the tests run in.
 *
 * @returns The absolute path.
 */
function directoryInUse(): string {
    return resolve(CLEAN_UP_DIRECTORY);
}

/**
 * Says that there is nothing to do. It names the folder, because tests that ran in another folder
 * keep their records there.
 *
 * @returns The message.
 */
function nothingLeft(): string {
    return `Nothing is left of earlier runs in ${directoryInUse()}.`;
}

/**
 * Returns this process's log.
 *
 * @returns The log.
 *
 * @internal
 */
export async function logOfWorker(): Promise<CreationLog> {
    workerLog ??= CreationLog.create(directoryInUse());
    return workerLog;
}

/**
 * Lists what ended runs left behind, without deleting anything.
 *
 * @returns The items, newest first within each worker of a run.
 */
function listLeftovers(): readonly ICreation[] {
    return CreationLog.abandoned(directoryInUse()).flatMap(({ open }) => open);
}

/**
 * Deletes what ended runs left behind. Other workers wait, so that no test starts beside leftovers.
 *
 * @param remove - Deletes one item.
 * @param limits - When to stop, and what to leave.
 * @returns What was deleted and what was not.
 */
async function removeLeftovers(
    remove: TRemoveItem,
    limits: IRemovalLimits,
): Promise<IRemovedLeftovers> {
    const { deadline, isForLater = () => false } = limits;
    const directory = directoryInUse();
    if (CreationLog.abandoned(directory).length === 0) {
        return { deleted: 0, left: [], later: 0 };
    }
    const log = LOGGER.child('clean-up');
    const release = await acquireLock(join(directory, 'records', '.lock'), {
        staleAfter: LOCK_STALE_AFTER,
        timeout: CLEAN_UP_TIMEOUT / 2,
        clock: Date.now,
        log,
        label: 'clean-up',
    });
    try {
        const left: string[] = [];
        let deleted = 0;
        let later = 0;
        // Read again under the lock: another worker may have deleted everything by now.
        for (const abandoned of CreationLog.abandoned(directory)) {
            const items = abandoned.open.filter((creation) => !isForLater(creation));
            later += abandoned.open.length - items.length;
            const kept = await removeCreations(abandoned, items, remove, deadline);
            abandoned.discardIfDone();
            left.push(...kept);
            deleted += items.length - kept.length;
        }
        return { deleted, left, later };
    } finally {
        await release();
    }
}

/**
 * Deletes what ended runs left behind, before the first test of a worker. The test has nothing to do
 * with them, so a problem is only a warning, and a long list is not finished.
 *
 * @param remove - Deletes one item.
 *
 * @internal
 */
export async function removeLeftoversBeforeTests(remove: TRemoveItem): Promise<void> {
    try {
        const { left } = await removeLeftovers(remove, {
            deadline: Date.now() + CLEAN_UP_TIMEOUT / 4,
        });
        warnAboutLeft(left);
    } catch (error: unknown) {
        const reason = messageOf(error);
        LOGGER.child('clean-up').warn(`What earlier runs left was not deleted: ${reason}`);
    }
}

/**
 * Does what the `clean-up` command asks for, and prints it.
 *
 * @param listOnly - Whether to only list the items.
 * @param remove - Deletes one item.
 * @param isForLater - Whether to leave an item, without a message, to a later project of the command.
 * @throws An `Error` that names each item that may still be there.
 *
 * @internal
 */
export async function handleLeftovers(
    listOnly: boolean,
    remove: TRemoveItem,
    isForLater: (creation: ICreation) => boolean,
): Promise<void> {
    if (listOnly) {
        const items = listLeftovers().map(describeLeftover);
        LOGGER.info(
            items.length === 0 ? nothingLeft() : `Left by earlier runs:\n${items.join('\n')}`,
        );
        return;
    }
    const { deleted, left, later } = await removeLeftovers(remove, { isForLater });
    if (left.length > 0) {
        throw new Error(`These may still be there:\n${left.join('\n')}`);
    }
    if (deleted > 0) {
        LOGGER.info(`Deleted ${String(deleted)} left by earlier runs.`);
    } else if (later === 0) {
        LOGGER.info(nothingLeft());
    }
}

/**
 * Describes a leftover for `clean-up --dry-run`.
 *
 * @param creation - The item.
 * @returns A line with its API, endpoint, identifier, address and time.
 */
function describeLeftover(creation: ICreation): string {
    const known = creation.identifiers === undefined ? ', identifier not known' : '';
    return `${describeCreation(creation)} at ${creation.baseUrl}, created ${creation.at}${known}`;
}
