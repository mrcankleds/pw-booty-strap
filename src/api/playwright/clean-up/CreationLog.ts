// The record of what tests created, on disk. Each line is written before the test goes on, so what a
// killed run leaves behind can still be found and deleted.

import { appendFileSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ownerHasEnded, ownerMarker } from '../../../auth/internal/file-lock.ts';
import { preparePrivateDirectory } from '../../../auth/internal/private-files.ts';
import { isRecord } from '../../../lib/values/index.ts';
import type { IPlace, TIdentifiers } from './creations.ts';

/**
 * Where the log files are, relative to the folder that tests run in.
 *
 * @internal
 */
export const CLEAN_UP_DIRECTORY = 'playwright/.clean-up';

/**
 * The folder inside {@link CLEAN_UP_DIRECTORY} that holds one file per worker, and the locks.
 *
 * @internal
 */
export const RECORDS_FOLDER = 'records';

/** The ending of the log files. */
const LOG_SUFFIX = '.jsonl';

/**
 * After how long, in milliseconds, a file that nothing was added to counts as abandoned although its
 * process cannot be checked, because it ran on another machine or in another container.
 */
const ABANDONED_AFTER = 24 * 60 * 60 * 1000;

/**
 * One thing that a test created, or may have created.
 *
 * @internal
 */
export interface ICreation extends IPlace {
    /** Tells the entries of one file apart. */
    readonly key: string;
    /** The API identity that created it, or an empty string for nobody. */
    readonly identity: string;
    /** When the request was sent, in ISO format. */
    readonly at: string;
    /** Its identifiers. Absent until the server has answered, and when the answer did not tell. */
    readonly identifiers?: TIdentifiers;
}

/**
 * What a creation is recorded with before the server has answered.
 *
 * @internal
 */
export type TNewCreation = Omit<ICreation, 'at' | 'identifiers' | 'key'>;

/**
 * Reads a value as a record of strings.
 *
 * @param value - The value.
 * @returns The record, or `undefined`.
 */
function asIdentifiers(value: unknown): TIdentifiers | undefined {
    if (!isRecord(value)) {
        return undefined;
    }
    const entries = Object.entries(value).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
    );
    return entries.length === Object.keys(value).length ? Object.fromEntries(entries) : undefined;
}

/**
 * Reads one line of a log file as a creation.
 *
 * @param line - The parsed line.
 * @returns The creation, or `undefined` when the line is something else.
 */
function asCreation(line: Readonly<Record<string, unknown>>): ICreation | undefined {
    const { key, api, baseUrl, endpoint, identity, at } = line;
    return typeof key === 'string' &&
        typeof api === 'string' &&
        typeof baseUrl === 'string' &&
        typeof endpoint === 'string' &&
        typeof identity === 'string' &&
        typeof at === 'string'
        ? { key, api, baseUrl, endpoint, identity, at }
        : undefined;
}

/**
 * One worker's record of what its tests created and have not deleted yet.
 *
 * @remarks
 * The first line of a file says which process writes it. Every other line adds a creation, adds its
 * identifiers, or closes it. Lines are only ever added, and in one call each, so a process that is
 * killed leaves at most one unfinished line, which is ignored. The file holds no body, token or
 * header. It is deleted as soon as nothing in it is open.
 *
 * @internal
 */
export class CreationLog {
    /** The file. */
    readonly #path: string;
    /** The creations that are not closed, oldest first. */
    readonly #open: Map<string, ICreation>;
    /** How many creations this log has recorded, for their keys. */
    #count: number;
    /** Whether the file exists. */
    #exists: boolean;

    /**
     * Creates a log.
     *
     * @param path - The file, which is created when there is something to record.
     * @param open - The creations that the file already holds.
     */
    private constructor(path: string, open?: ReadonlyMap<string, ICreation>) {
        this.#path = path;
        this.#open = new Map(open);
        this.#count = 0;
        this.#exists = open !== undefined;
    }

    /**
     * Creates this process's log.
     *
     * @param directory - The clean-up directory.
     * @returns The log. Its file does not exist until something is recorded.
     * @throws An `Error` when the directory belongs to something else or cannot be written.
     */
    public static async create(directory: string): Promise<CreationLog> {
        const folder = await preparePrivateDirectory(
            directory,
            RECORDS_FOLDER,
            CLEAN_UP_DIRECTORY,
            'clean-up directory',
        );
        const name = `${String(Date.now())}-${String(process.pid)}${LOG_SUFFIX}`;
        return new CreationLog(join(folder, name));
    }

    /**
     * Opens the logs of runs that have ended without deleting everything.
     *
     * @param directory - The clean-up directory.
     * @returns The logs, oldest first. Those of a run that is still going are left out.
     */
    public static abandoned(directory: string): CreationLog[] {
        const folder = join(directory, RECORDS_FOLDER);
        let names: string[];
        try {
            names = readdirSync(folder).filter((name) => name.endsWith(LOG_SUFFIX));
        } catch {
            return [];
        }
        return names.sort().flatMap((name) => {
            const log = CreationLog.#read(join(folder, name));
            return log === undefined ? [] : [log];
        });
    }

    /**
     * Reads one file, if its run has ended.
     *
     * @param path - The file.
     * @returns The log, or `undefined` when its run is still going, or another run has just deleted it.
     */
    static #read(path: string): CreationLog | undefined {
        let text: string;
        let age: number;
        try {
            text = readFileSync(path, 'utf8');
            age = Date.now() - statSync(path).mtimeMs;
        } catch {
            return undefined;
        }
        const [owner = '', ...lines] = text.split('\n');
        if (!ownerHasEnded(owner) && age < ABANDONED_AFTER) {
            return undefined;
        }
        const open = new Map<string, ICreation>();
        for (const line of lines) {
            CreationLog.#replay(open, line);
        }
        return new CreationLog(path, open);
    }

    /**
     * Applies one line of a file.
     *
     * @param open - The open creations, changed in place.
     * @param line - The line. One that was not written to its end is ignored.
     */
    static #replay(open: Map<string, ICreation>, line: string): void {
        let value: unknown;
        try {
            value = JSON.parse(line);
        } catch {
            return;
        }
        if (!isRecord(value) || typeof value['key'] !== 'string') {
            return;
        }
        const { key } = value;
        const known = open.get(key) ?? asCreation(value);
        const identifiers = asIdentifiers(value['identifiers']);
        if (value['closed'] === true) {
            open.delete(key);
        } else if (known !== undefined) {
            open.set(key, identifiers === undefined ? known : { ...known, identifiers });
        }
    }

    /**
     * What is still to be deleted, newest first, so that what belongs to something goes before it.
     *
     * @returns The creations.
     */
    public get open(): readonly ICreation[] {
        return [...this.#open.values()].reverse();
    }

    /**
     * Records that something is about to be created, or was.
     *
     * @param creation - What and where.
     * @param identifiers - Its identifiers, when they are known.
     * @returns The key of the entry.
     * @throws An `Error` when the file cannot be written. Nothing should be created then.
     */
    public add(creation: TNewCreation, identifiers?: TIdentifiers): string {
        this.#count += 1;
        const { api, baseUrl, endpoint, identity } = creation;
        const entry: ICreation = {
            key: `${String(process.pid)}-${String(this.#count)}`,
            at: new Date().toISOString(),
            api,
            baseUrl,
            endpoint,
            identity,
            ...(identifiers === undefined ? {} : { identifiers }),
        };
        this.#write(entry);
        this.#open.set(entry.key, entry);
        return entry.key;
    }

    /**
     * Adds the identifiers of a creation once the server has told them.
     *
     * @param key - The key of the entry.
     * @param identifiers - The identifiers.
     */
    public identify(key: string, identifiers: TIdentifiers): void {
        const entry = this.#open.get(key);
        if (entry !== undefined) {
            this.#write({ key, identifiers });
            this.#open.set(key, { ...entry, identifiers });
        }
    }

    /**
     * Closes an entry: the item is gone, was never created, or cannot be found.
     *
     * @param key - The key of the entry.
     */
    public close(key: string): void {
        if (this.#open.delete(key)) {
            this.#write({ key, closed: true });
        }
        this.discardIfDone();
    }

    /** Deletes the file when nothing in it is open. */
    public discardIfDone(): void {
        if (this.#open.size === 0 && this.#exists) {
            rmSync(this.#path, { force: true });
            this.#exists = false;
        }
    }

    /**
     * Adds a line to the file, creating the file when needed.
     *
     * @param line - What to write.
     */
    #write(line: object): void {
        const owner = this.#exists ? '' : `${ownerMarker()}\n`;
        appendFileSync(this.#path, `${owner}${JSON.stringify(line)}\n`, { mode: 0o600 });
        this.#exists = true;
    }
}
