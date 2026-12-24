// Deletes recorded items through the API, as the identity that created them or one that may.

import type { APIRequestContext } from '@playwright/test';
import type { IIdentityHandle } from '../../../auth/types.ts';
import { createBinder } from '../../client/index.ts';
import type { IApiDefinition } from '../../types/index.ts';
import type { ICreation } from './CreationLog.ts';
import { removalIn, type TIdentifiers } from './creations.ts';

/**
 * What an {@link ItemRemover} needs from the test that it works for.
 *
 * @internal
 */
export interface IRemoverOptions {
    /** The APIs by slug, with the base URLs that are in use. */
    readonly definitions: Readonly<Record<string, IApiDefinition>>;
    /** Who deletes everything, or `undefined` for whoever created it first of all. */
    readonly deleteAs: string | undefined;
    /** Who tries again when whoever created an item may not delete it, if there is somebody. */
    readonly fallback: string | undefined;
    /**
     * Returns the handle of an identity.
     *
     * @param name - The identity's name.
     * @returns The handle.
     * @throws An `Error` when there is no such identity.
     */
    readonly handle: (name: string) => IIdentityHandle;
    /**
     * Whether an identity has a saved login, which takes the place of a missing token.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @returns `true` when it has.
     */
    readonly hasSavedLogin: (name: string) => boolean;
    /**
     * Opens a request context for an identity, with its saved login when one of the APIs needs it.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @returns The context.
     */
    readonly open: (name: string) => Promise<APIRequestContext>;
}

/**
 * Whether the answer to a `DELETE` says that the item is gone, now or already.
 *
 * @param status - The status.
 * @returns `true` for a success, `404` and `410`.
 */
function isGone(status: number): boolean {
    return (status >= 200 && status < 300) || status === 404 || status === 410;
}

/**
 * Whether the answer to a `DELETE` is a redirect. It is not followed: the next address can be that of
 * the whole list, and a sign-in page that answers `200` says nothing about the item.
 *
 * @param status - The status.
 * @returns `true` for a redirect.
 */
function isRedirect(status: number): boolean {
    return status >= 300 && status < 400;
}

/** What came of asking somebody to delete an item. */
interface IAttempt {
    /** Why the item may still be there, or `undefined` when it is gone. */
    readonly problem: string | undefined;
    /** Whether somebody else might be allowed to delete it. */
    readonly isRefused: boolean;
}

/**
 * Deletes items, one request each, and keeps one request context per identity.
 *
 * @internal
 */
export class ItemRemover {
    /** What the test provides. */
    readonly #options: IRemoverOptions;
    /** The request contexts by identity. */
    readonly #contexts = new Map<string, Promise<APIRequestContext>>();

    /**
     * Creates a remover.
     *
     * @param options - What the test provides.
     */
    public constructor(options: IRemoverOptions) {
        this.#options = options;
    }

    /**
     * Opens the contexts for some items now, for when the test's own fixtures end before the items
     * are deleted.
     *
     * @param creations - The items.
     */
    public async prepare(creations: readonly ICreation[]): Promise<void> {
        const names = new Set(creations.flatMap((creation) => this.#namesFor(creation)));
        await Promise.all([...names].map(async (name) => this.#contextFor(name)));
    }

    /**
     * Whether an item was created at the address that its API has now.
     *
     * @param creation - The item.
     * @returns `false` also when the config no longer has the API.
     */
    public isAtAddressInUse(creation: ICreation): boolean {
        return this.#options.definitions[creation.api]?.baseUrl === creation.baseUrl;
    }

    /**
     * Deletes one item.
     *
     * @param creation - Where it belongs, and who created it.
     * @param identifiers - Its identifiers.
     * @param signal - Stops waiting for the API, whoever is asked.
     * @returns `undefined` when it is gone, or the reason why it may still be there.
     */
    public async remove(
        creation: ICreation,
        identifiers: TIdentifiers,
        signal: AbortSignal,
    ): Promise<string | undefined> {
        const found = removalIn(this.#options.definitions, creation.api, creation.endpoint);
        if (found === undefined) {
            return 'the schema no longer has a DELETE for it.';
        }
        const { definition, removal } = found;
        if (definition.baseUrl !== creation.baseUrl) {
            // Credentials only go to an address that the project uses, never to one from a file.
            return 'it was created at another address than the one in use now.';
        }
        let problem: string | undefined;
        for (const name of this.#namesFor(creation)) {
            const attempt = await this.#attempt(name, definition, removal.id, identifiers, signal);
            ({ problem } = attempt);
            if (!attempt.isRefused) {
                break;
            }
        }
        return problem;
    }

    /** Closes the request contexts. */
    public async dispose(): Promise<void> {
        const contexts = await Promise.allSettled(this.#contexts.values());
        await Promise.all(
            contexts.map(async (result) =>
                result.status === 'fulfilled' ? result.value.dispose() : undefined,
            ),
        );
        this.#contexts.clear();
    }

    /**
     * Has somebody delete an item.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @param definition - The item's API.
     * @param operation - The operation that deletes it.
     * @param path - Its identifiers.
     * @param signal - Stops waiting for the API.
     * @returns What came of it.
     */
    async #attempt(
        name: string,
        definition: IApiDefinition,
        operation: string,
        path: TIdentifiers,
        signal: AbortSignal,
    ): Promise<IAttempt> {
        try {
            const status = await this.#send(name, definition, operation, path, signal);
            return {
                problem: isGone(status) ? undefined : `the API answered ${String(status)}.`,
                isRefused: status === 401 || status === 403 || isRedirect(status),
            };
        } catch (error: unknown) {
            if (signal.aborted) {
                return { problem: 'the API did not answer in time.', isRefused: false };
            }
            // Nobody has no credential to send, for example.
            const problem = error instanceof Error ? error.message : String(error);
            return { problem, isRefused: true };
        }
    }

    /**
     * Sends one `DELETE`, and once more with renewed credentials after a `401`.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @param definition - Its API.
     * @param operation - The operation that deletes it.
     * @param path - Its identifiers.
     * @param signal - Stops waiting for the API.
     * @returns The status of the answer.
     */
    async #send(
        name: string,
        definition: IApiDefinition,
        operation: string,
        path: TIdentifiers,
        signal: AbortSignal,
    ): Promise<number> {
        const identity = name === '' ? undefined : this.#options.handle(name);
        const context = await this.#contextFor(name);
        let status = 401;
        for (const forceRefresh of [false, true]) {
            const binder = createBinder(definition, context, {
                credentialContext: { identity, forceRefresh },
                hasSavedLogin: this.#options.hasSavedLogin(name),
                redirect: 'manual',
            });
            ({ status } = await binder.raw(operation)({ path, signal }));
            if (status !== 401) {
                break;
            }
        }
        return status;
    }

    /**
     * Decides who deletes an item.
     *
     * @param creation - The item.
     * @returns The names of the identities to ask in turn. An empty string stands for nobody.
     */
    #namesFor(creation: ICreation): readonly string[] {
        const { deleteAs, fallback } = this.#options;
        const names = deleteAs === undefined ? [creation.identity, fallback] : [deleteAs];
        return [...new Set(names)].filter((name) => name !== undefined);
    }

    /**
     * Finds the request context of an identity.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @returns The context, which is opened when it is first needed.
     */
    async #contextFor(name: string): Promise<APIRequestContext> {
        const known = this.#contexts.get(name);
        if (known !== undefined) {
            return known;
        }
        const opened = this.#options.open(name);
        this.#contexts.set(name, opened);
        return opened;
    }
}
