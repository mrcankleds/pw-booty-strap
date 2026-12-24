// Follows the requests of one test, records what they create, and deletes it afterwards.

import { lastParameter, parameterNames } from '../../path-pattern.ts';
import { LOGGER } from '../../../log/index.ts';
import type { TFinishCall } from '../../client/index.ts';
import type { IApiDefinition } from '../../types/index.ts';
import type { CreationLog, ICreation } from './CreationLog.ts';
import {
    createdBy,
    isExact,
    matchCall,
    removalIn,
    type IMatchedCall,
    type TIdentifiers,
} from './creations.ts';

/**
 * The logger for clean-up.
 *
 * @internal
 */
const LOG = LOGGER.child('clean-up');

/** How many items a warning names before it only counts them. */
const MOST_WARNINGS = 5;

/** How long, in milliseconds, the API may take to delete one item. */
const REMOVAL_TIMEOUT = 10_000;

/**
 * Deletes one item. Resolves with `undefined` when the item is gone, and otherwise with the reason
 * why it may still be there.
 *
 * @internal
 */
export type TRemoveItem = (
    creation: ICreation,
    identifiers: TIdentifiers,
    signal: AbortSignal,
) => Promise<string | undefined>;

/**
 * Names a creation in a message, such as `shop /products/12`.
 *
 * @param creation - The creation.
 * @returns The description. It has no address and no body.
 *
 * @internal
 */
export function describeCreation(creation: ICreation): string {
    const { api, endpoint, identifiers } = creation;
    const own = Object.values(identifiers ?? {});
    return `${api} ${endpoint}${own.length === 0 ? '' : ` (${own.join(', ')})`}`;
}

/**
 * Deletes recorded items, one after another, and closes the entries of those that are gone.
 *
 * @param log - The log that holds them.
 * @param creations - The entries, in the order in which to delete them.
 * @param remove - Deletes one item.
 * @param deadline - When to stop, in epoch milliseconds. What is not deleted by then stays in the
 *   log for the next run.
 * @returns A message for each item that may still be there.
 *
 * @internal
 */
export async function removeCreations(
    log: CreationLog,
    creations: readonly ICreation[],
    remove: TRemoveItem,
    deadline = Number.POSITIVE_INFINITY,
): Promise<readonly string[]> {
    const left: string[] = [];
    for (const creation of creations) {
        const timeLeft = deadline - Date.now();
        if (timeLeft <= 0) {
            left.push(`${describeCreation(creation)} was not deleted: there was no time left.`);
            continue;
        }
        const { identifiers, key, at } = creation;
        if (identifiers === undefined) {
            // Asking again next time would not find it either, so it is reported once.
            left.push(
                `${describeCreation(creation)} may have something left that a request created at ${at}: its identifier is not known. Look for it and delete it by hand.`,
            );
            log.close(key);
            continue;
        }
        const signal = AbortSignal.timeout(Math.min(REMOVAL_TIMEOUT, Math.ceil(timeLeft)));
        const reason = await remove(creation, identifiers, signal);
        if (reason === undefined) {
            LOG.debug(`deleted ${describeCreation(creation)}`);
            log.close(key);
        } else {
            left.push(`${describeCreation(creation)} was not deleted: ${reason}`);
        }
    }
    return left;
}

/**
 * Prints what may still be there.
 *
 * @param left - The messages.
 *
 * @internal
 */
export function warnAboutLeft(left: readonly string[]): void {
    for (const message of left.slice(0, MOST_WARNINGS)) {
        LOG.warn(message);
    }
    if (left.length > MOST_WARNINGS) {
        LOG.warn(
            `${String(left.length - MOST_WARNINGS)} more may be left. List them with \`npx pw-booty-strap clean-up --dry-run\`.`,
        );
    }
}

/**
 * Records what one test creates.
 *
 * @internal
 */
export class CreationTracker {
    /** The worker's log. */
    readonly #log: CreationLog;
    /** The APIs, with the base URLs that this test uses. */
    readonly #definitions: Readonly<Record<string, IApiDefinition>>;
    /** The entries of this test. Those of earlier tests that could not be deleted stay out. */
    readonly #keys = new Set<string>();

    /**
     * Creates a tracker.
     *
     * @param log - The worker's log.
     * @param definitions - The APIs by slug, with the base URLs that this test uses.
     */
    public constructor(log: CreationLog, definitions: Readonly<Record<string, IApiDefinition>>) {
        this.#log = log;
        this.#definitions = definitions;
    }

    /**
     * Whether a request could create something that this tracker records.
     *
     * @param method - The request's method, in upper case.
     * @param url - Its URL.
     * @returns `true` when it could.
     */
    public creates(method: string, url: URL): boolean {
        return method !== 'DELETE' && this.#match(method, url) !== undefined;
    }

    /**
     * Notes that a request is about to be sent.
     *
     * @param method - The request's method, in upper case.
     * @param url - Its URL.
     * @param identity - The API identity that can delete what it creates, or an empty string.
     * @returns What to call when it has ended, or `undefined` when it creates and deletes nothing
     *   that is recorded.
     * @throws An `Error` when the log cannot be written, so that nothing is created unrecorded.
     */
    public start(method: string, url: URL, identity: string): TFinishCall | undefined {
        const call = this.#match(method, url);
        if (call === undefined) {
            return undefined;
        }
        if (method === 'DELETE') {
            return (outcome) => {
                if (typeof outcome === 'object' && outcome.status >= 200 && outcome.status < 300) {
                    this.#closeMatching(call);
                }
            };
        }
        const entry = { ...call.place, identity };
        const key = this.#log.add(entry);
        this.#keys.add(key);
        return (outcome) => {
            if (outcome === undefined) {
                return;
            }
            const created = outcome === 'not sent' ? [] : createdBy(call, outcome);
            if (created === undefined) {
                return;
            }
            const [first, ...others] = created;
            // The others go first: a kill between two lines must not lose any of them.
            for (const identifiers of others) {
                this.#keys.add(this.#log.add(entry, identifiers));
            }
            if (first === undefined) {
                this.#forget(key);
            } else {
                this.#log.identify(key, first);
            }
        };
    }

    /**
     * Records something that was created in a way that cannot be seen here.
     *
     * @param api - The API's slug.
     * @param endpoint - The endpoint's path in the schema.
     * @param identifier - The item's identifier, or all of its path's parameters by name.
     * @param identity - The API identity that can delete it, or an empty string.
     * @throws An `Error` when the API has no such endpoint, cannot delete its items, or an
     *   identifier is missing or a number too large to be exact.
     */
    public track(
        api: string,
        endpoint: string,
        identifier: string | number | Readonly<Record<string, string | number>>,
        identity: string,
    ): void {
        const found = removalIn(this.#definitions, api, endpoint);
        if (found === undefined) {
            throw new Error(
                `cleanUp.track("${api}", "${endpoint}") cannot work: the schema has no DELETE for an item of that endpoint.`,
            );
        }
        const { definition, removal } = found;
        const names = parameterNames(removal.path);
        const given =
            typeof identifier === 'object'
                ? identifier
                : { [lastParameter(removal.path)]: identifier };
        const missing = names.filter((name) => (given[name] ?? '') === '');
        if (missing.length > 0) {
            throw new Error(
                `cleanUp.track("${api}", "${endpoint}") needs ${missing.join(' and ')}, for ${removal.path}.`,
            );
        }
        const rounded = names.find((name) => {
            const value = given[name];
            return typeof value === 'number' && !isExact(value);
        });
        if (rounded !== undefined) {
            throw new Error(
                `cleanUp.track("${api}", "${endpoint}") cannot use the number for ${rounded}: JavaScript rounds numbers this large, so it may be another item's. Give it as text.`,
            );
        }
        const identifiers = Object.fromEntries(names.map((name) => [name, String(given[name])]));
        const { baseUrl } = definition;
        this.#keys.add(this.#log.add({ api, baseUrl, endpoint, identity }, identifiers));
    }

    /**
     * What this test created and has not deleted, newest first.
     *
     * @returns The entries.
     */
    public get open(): readonly ICreation[] {
        return this.#log.open.filter(({ key }) => this.#keys.has(key));
    }

    /**
     * Deletes everything that this test created, and warns about what may still be there.
     *
     * @param remove - Deletes one item.
     * @param deadline - When to stop, in epoch milliseconds.
     */
    public async removeAll(remove: TRemoveItem, deadline: number): Promise<void> {
        warnAboutLeft(await removeCreations(this.#log, this.open, remove, deadline));
    }

    /**
     * Matches a request against every API.
     *
     * @param method - The request's method, in upper case.
     * @param url - Its URL.
     * @returns The match, or `undefined`.
     */
    #match(method: string, url: URL): IMatchedCall | undefined {
        for (const definition of Object.values(this.#definitions)) {
            if (definition.cleanUp === false) {
                continue;
            }
            const call = matchCall(definition, method, url);
            if (call !== undefined) {
                return call;
            }
        }
        return undefined;
    }

    /**
     * Closes the entries of an item that the test deleted itself.
     *
     * @param call - The request that deleted it.
     */
    #closeMatching(call: IMatchedCall): void {
        const { place, known } = call;
        for (const { key, api, baseUrl, endpoint, identifiers } of this.open) {
            if (
                api === place.api &&
                baseUrl === place.baseUrl &&
                endpoint === place.endpoint &&
                identifiers !== undefined &&
                Object.entries(known).every(([name, value]) => identifiers[name] === value)
            ) {
                this.#forget(key);
            }
        }
    }

    /**
     * Closes an entry that needs nothing more.
     *
     * @param key - Its key.
     */
    #forget(key: string): void {
        this.#keys.delete(key);
        this.#log.close(key);
    }
}
