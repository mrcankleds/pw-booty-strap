// A lock file that one process at a time can hold, also after a process was killed with it.

import { createHash, randomUUID } from 'node:crypto';
import { readlinkSync } from 'node:fs';
import { open, utimes } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { isRecord } from '../../lib/is-record.ts';
import { isMissingPathError } from '../../lib/missing-path.ts';
import { retryTransientFs } from '../../lib/transient-fs.ts';
import {
    createExclusive,
    listOrUndefined,
    PENDING_SUFFIX,
    readOrUndefined,
    removeQuietly,
} from './private-files.ts';
import { errorCode, sleep } from './shared.ts';
import type { IAuthLogger } from '../types.ts';

/** The first and longest delays of the lock backoff, in milliseconds. */
const LOCK_BACKOFF = { first: 10, max: 250 } as const;

/** How long, in milliseconds, a wait for a lock lasts before it is reported. */
const LOCK_WARN_AFTER = 1000;

/**
 * How {@link acquireLock} waits.
 */
export interface ILockOptions {
    /** After how long, in milliseconds, a lock file is treated as abandoned. */
    readonly staleAfter: number;
    /** How long, in milliseconds, to wait before giving up. */
    readonly timeout: number;
    /**
     * After how long, in milliseconds, a wait is reported as a warning. Defaults to one second.
     */
    readonly warnAfter?: number;
    /** The clock in epoch milliseconds, used to judge staleness. */
    readonly clock: () => number;
    /** Where the waiting and stale-lock warnings go. */
    readonly log: IAuthLogger;
    /** What the messages call the locked thing, such as `token`. */
    readonly label: string;
}

/**
 * The process that wrote a lock file, as far as it can be told apart from others.
 */
interface ILockOwner {
    /** The process id. */
    readonly pid: number;
    /** The host name. */
    readonly host: string;
    /** The process id namespace on Linux, which tells containers apart, otherwise empty. */
    readonly namespace: string;
}

/**
 * A lock file as seen at one moment.
 *
 * @internal
 */
export interface ILockSnapshot {
    /** Its text, or an empty string when it cannot be read. */
    readonly text: string;
    /** When it was last modified, in epoch milliseconds. */
    readonly mtimeMs: number;
}

/**
 * The namespace that this process's id belongs to.
 *
 * @returns The Linux process id namespace, or an empty string where there is none to read.
 */
function pidNamespace(): string {
    try {
        return readlinkSync('/proc/self/ns/pid');
    } catch {
        return '';
    }
}

/** Where this process's id has a meaning. */
const HERE = { host: hostname(), namespace: pidNamespace() } as const;

/**
 * Creates the text that marks what this process holds, such as a lock: the process, plus a random id.
 *
 * @returns The marker.
 *
 * @internal
 */
export function ownerMarker(): string {
    return JSON.stringify({ pid: process.pid, ...HERE, id: randomUUID() });
}

/**
 * Reads the owner from a lock file's text.
 *
 * @param text - The text.
 * @returns The owner, or `undefined` for an empty, damaged or old-format file.
 */
function parseOwner(text: string): ILockOwner | undefined {
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        return undefined;
    }
    if (!isRecord(value)) {
        return undefined;
    }
    const { pid, host, namespace } = value;
    return typeof pid === 'number' &&
        Number.isSafeInteger(pid) &&
        pid > 0 &&
        typeof host === 'string' &&
        typeof namespace === 'string'
        ? { pid, host, namespace }
        : undefined;
}

/**
 * Whether the process that wrote an {@link ownerMarker} is known to have ended.
 *
 * @remarks
 * A process id means nothing on another host or in another container, so only owners from here
 * are checked. Signal `0` sends nothing: it fails with `ESRCH` when there is no such process, and
 * with `EPERM` when there is one that belongs to someone else.
 *
 * @param text - The marker, such as a lock file's text.
 * @returns `true` only when the owner is from here and no longer exists.
 *
 * @internal
 */
export function ownerHasEnded(text: string): boolean {
    const owner = parseOwner(text);
    if (owner?.host !== HERE.host || owner.namespace !== HERE.namespace) {
        return false;
    }
    try {
        process.kill(owner.pid, 0);
        return false;
    } catch (error) {
        return errorCode(error) === 'ESRCH';
    }
}

/**
 * Whether a lock is no longer held: its process has ended, or it is older than the stale limit.
 *
 * @param lock - The lock as seen.
 * @param options - The stale limit and clock.
 * @returns `true` when it may be taken over.
 */
function isAbandoned(lock: ILockSnapshot, options: ILockOptions): boolean {
    return options.clock() - lock.mtimeMs > options.staleAfter || ownerHasEnded(lock.text);
}

/**
 * Reads a lock file's text and modification time through one handle, so that both belong to the
 * same file.
 *
 * @param path - The file.
 * @returns The snapshot, or `undefined` when the file does not exist.
 */
async function snapshotOf(path: string): Promise<ILockSnapshot | undefined> {
    try {
        const handle = await retryTransientFs(async () => open(path, 'r'));
        try {
            const { mtimeMs } = await handle.stat();
            const text = await handle.readFile('utf8').catch(() => '');
            return { text, mtimeMs };
        } finally {
            await handle.close();
        }
    } catch (error) {
        if (isMissingPathError(error)) {
            return undefined;
        }
        throw error;
    }
}

/**
 * Removes the temporary files that killed processes left in a lock folder. They block nothing, so
 * one that cannot be read is left for later.
 *
 * @param folder - The folder of the lock files.
 * @param options - The stale limit and clock.
 */
async function removeAbandonedPending(folder: string, options: ILockOptions): Promise<void> {
    const names = (await listOrUndefined(folder)) ?? [];
    await Promise.all(
        names
            .filter((name) => name.endsWith(PENDING_SUFFIX))
            .map(async (name) => {
                const pending = join(folder, name);
                const seen = await snapshotOf(pending).catch(() => undefined);
                if (seen !== undefined && isAbandoned(seen, options)) {
                    await removeQuietly(pending);
                }
            }),
    );
}

/**
 * The file that grants the right to remove one particular abandoned lock.
 *
 * @param path - The lock file.
 * @param lock - The abandoned lock, whose text and time are part of the name.
 * @returns The claim file's path.
 *
 * @internal
 */
export function takeoverClaimPath(path: string, lock: ILockSnapshot): string {
    const key = createHash('sha256')
        .update(`${String(lock.mtimeMs)}\n${lock.text}`)
        .digest('hex')
        .slice(0, 16);
    return `${path}.takeover.${key}`;
}

/**
 * Removes a lock file that has been abandoned.
 *
 * @remarks
 * Only the process that holds the claim on this very lock (its text and modification time) may
 * remove it, and it examines the file again first. A lock taken in the meantime differs, so it is
 * never removed. A claim whose own process was killed is removed, and the caller tries again.
 *
 * @param path - The lock file.
 * @param options - The stale limit, clock and logger.
 * @returns `true` when a retry is worthwhile: the lock or a claim on it was abandoned, or it is gone.
 */
async function removeIfAbandoned(path: string, options: ILockOptions): Promise<boolean> {
    const seen = await snapshotOf(path);
    if (seen === undefined) {
        return true;
    }
    if (!isAbandoned(seen, options)) {
        return false;
    }
    const claim = takeoverClaimPath(path, seen);
    if (!(await createExclusive(claim, ownerMarker()))) {
        const other = await snapshotOf(claim);
        const isLeft = other !== undefined && isAbandoned(other, options);
        if (isLeft) {
            await removeQuietly(claim);
        }
        return isLeft;
    }
    try {
        const now = await snapshotOf(path);
        if (now?.text === seen.text && now.mtimeMs === seen.mtimeMs) {
            options.log.warn(
                ownerHasEnded(seen.text)
                    ? `Removing the ${options.label} lock of a process that has ended.`
                    : `Removing a stale ${options.label} lock.`,
            );
            await removeQuietly(path);
        }
        return true;
    } finally {
        await removeQuietly(claim);
    }
}

/**
 * Says which lock is being waited for and who holds it.
 *
 * @param path - The lock file.
 * @param label - What is locked.
 * @returns The description, such as `the token lock "…", held by process 1 on host`.
 */
async function describeLock(path: string, label: string): Promise<string> {
    const owner = parseOwner((await readOrUndefined(path)) ?? '');
    const holder =
        owner === undefined
            ? 'an unknown process'
            : `process ${String(owner.pid)} on ${owner.host}`;
    return `the ${label} lock "${path}", held by ${holder}`;
}

/**
 * Renews a lock file's modification time, if it still holds this owner's marker.
 *
 * @param path - The lock file.
 * @param owner - The holder's marker.
 */
async function touchIfOwned(path: string, owner: string): Promise<void> {
    if ((await readOrUndefined(path)) !== owner) {
        return;
    }
    const now = new Date();
    try {
        await utimes(path, now, now);
    } catch {
        // Removed between the read and the touch; there is nothing left to keep fresh.
    }
}

/**
 * Keeps a held lock's modification time current, so that a holder that works for longer than the
 * stale limit (a slow token endpoint or UI login) is not mistaken for an abandoned one.
 *
 * @param path - The lock file.
 * @param owner - The text that marks this holder's lock.
 * @param staleAfter - The stale limit; the lock is touched three times within it.
 * @returns A function that stops the heartbeat.
 */
function heartbeat(path: string, owner: string, staleAfter: number): () => void {
    const timer = setInterval(
        () => void touchIfOwned(path, owner),
        Math.max(Math.floor(staleAfter / 3), 10),
    );
    timer.unref();
    return () => {
        clearInterval(timer);
    };
}

/**
 * Takes a cross-process lock by creating `path` exclusively, waiting with backoff. A lock whose
 * process has ended, or that is older than the stale limit, is treated as abandoned and removed.
 *
 * @remarks
 * The lock file holds an owner marker: the process id, the host name and a random id. Whether the
 * process still exists is only checked for an owner on this host (and, on Linux, in this process
 * id namespace); for any other, or an unreadable file, only the time limit applies. The file
 * appears with its marker already in it, except on a file system without hard links, where a
 * process killed while creating it leaves a lock that only the time limit clears. Temporary files
 * of killed processes are removed by a later call. A wait of more than a second is reported once.
 * While it is held its modification time is renewed,
 * and releasing it removes the file only when it still holds that marker, so a holder never
 * removes a lock that another process has since taken.
 *
 * @param path - The lock file.
 * @param options - How long to wait, when to say so, and when a lock is stale.
 * @returns A function that releases the lock. Calling it again does nothing.
 * @throws Error naming the lock file and how to clear it, when the lock cannot be taken before
 *   the timeout.
 */
export async function acquireLock(
    path: string,
    options: ILockOptions,
): Promise<() => Promise<void>> {
    await removeAbandonedPending(dirname(path), options);
    const started = Date.now();
    const deadline = started + options.timeout;
    const owner = ownerMarker();
    let delay: number = LOCK_BACKOFF.first;
    let warned = false;
    while (!(await createExclusive(path, owner))) {
        if ((await removeIfAbandoned(path, options)) && Date.now() <= deadline) {
            continue;
        }
        if (Date.now() > deadline) {
            throw new Error(
                `Timed out waiting for ${await describeLock(path, options.label)}. ` +
                    'If no other test run is using it, delete that file and try again.',
            );
        }
        if (!warned && Date.now() - started >= (options.warnAfter ?? LOCK_WARN_AFTER)) {
            warned = true;
            options.log.warn(
                `Waiting for ${await describeLock(path, options.label)}. ` +
                    'If no other test run is using it, delete that file to clear the lock.',
            );
        }
        await sleep(delay);
        delay = Math.min(delay * 2, LOCK_BACKOFF.max);
    }
    const stop = heartbeat(path, owner, options.staleAfter);
    return async (): Promise<void> => {
        stop();
        if ((await readOrUndefined(path)) === owner) {
            await removeQuietly(path);
        }
    };
}
