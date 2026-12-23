// The file-backed token cache shared by workers and runs.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../../../lib/atomic-write.ts';
import { retryTransientFs } from '../../../lib/transient-fs.ts';
import { LOGGER } from '../../../log/index.ts';
import { acquireLock } from '../../internal/file-lock.ts';
import { createExclusive, preparePrivateDirectory } from '../../internal/private-files.ts';
import { assertSafeName, isRecord, sleep } from '../../internal/shared.ts';
import type { IAuthLogger, IToken, ITokenProvider } from '../../types.ts';
import {
    DEFAULT_LOCK_STALE_AFTER,
    DEFAULT_LOCK_TIMEOUT,
    DEFAULT_RENEW_TIMEOUT,
    FILE_VERSION,
    isToken,
    nothingRejected,
    resolveFingerprint,
} from './helpers.ts';
import type { ITokenStoreGetOptions, ITokenStoreOptions } from './types.ts';
import { isMissingPathError } from '../../../lib/missing-path.ts';

/** The length of the salt, in bytes. */
const SALT_LENGTH = 32;

/** How long, in milliseconds, another process may take to write the salt that it has created. */
const SALT_TIMEOUT = 2000;

/** How long, in milliseconds, to wait before looking at an unfinished salt again. */
const SALT_POLL = 20;

/**
 * Reads a file that may not exist.
 *
 * @param path - The file.
 * @returns Its text, or `undefined` when there is no such file.
 */
async function readTextIfPresent(path: string): Promise<string | undefined> {
    try {
        return await readFile(path, 'utf8');
    } catch (error) {
        if (isMissingPathError(error)) {
            return undefined;
        }
        throw error;
    }
}

/**
 * Each store's keyed-hash function, so that {@link hashWithStoreSalt} can use the salt without the
 * class having a public method for it.
 */
const KEYED_HASHES = new WeakMap<TokenStore, (text: string) => Promise<string>>();

/**
 * Hashes a value with a store's secret salt, so that it can be part of a file name without
 * revealing it, such as a normalised `baseURL` in the storage-state cache key.
 *
 * @param store - The store whose salt is used.
 * @param value - Any JSON-serialisable value.
 * @returns A 16-digit hex string that is stable for the store's directory.
 * @throws Error when `store` was not created by the `TokenStore` constructor.
 *
 * @internal
 */
export async function hashWithStoreSalt(store: TokenStore, value: unknown): Promise<string> {
    const keyedHash = KEYED_HASHES.get(store);
    if (keyedHash === undefined) {
        throw new Error('The token store has no salt.');
    }
    return keyedHash(JSON.stringify(value));
}

/**
 * Caches tokens in memory and, for persisted providers, in files that workers and runs share.
 *
 * @remarks
 * Files live in `<directory>/tokens/<identity>.<credential>.<fingerprint>.json`. The fingerprint is
 * an HMAC-SHA256 (keyed by a random salt in `.salt`) of the provider's configuration including its secrets, so rotating a secret selects a
 * new file. The directory is private (`0o700`), files are `0o600`, and a `.gitignore` containing
 * `*` is created once. Writes are atomic (temporary file, then rename). A cross-process lock file
 * makes sure only one process contacts the token endpoint: after taking the lock the file is read
 * again, because another process may have refreshed it. Within a process, concurrent requests for
 * one token share a single promise. Providers that are not persisted are cached in memory only.
 *
 * Invalidation deletes the file without waiting for the lock, which a slow provider may hold for the
 * whole `renewTimeout`. Work that this store began earlier does not put its token back. Another
 * process that is getting a token at that very moment may; a server that refuses it gets a new one.
 */
export class TokenStore {
    /** The `tokens/` folder. */
    private readonly tokensDirectory: string;
    /** The options the store was created with. */
    private readonly options: ITokenStoreOptions;
    /** The clock in epoch milliseconds. */
    private readonly clock: () => number;
    /** Where messages go. */
    private readonly log: IAuthLogger;
    /** Tokens held in memory, by cache key. */
    private readonly memory = new Map<string, IToken>();
    /** Requests in progress, by cache key, for single-flight. */
    private readonly inFlight = new Map<string, Promise<IToken>>();
    /** How often each key has been invalidated by this store, to recognise older work. */
    private readonly invalidations = new Map<string, number>();
    /** Resolves once the directory and its `.gitignore` exist. */
    private prepared: Promise<void> | undefined;
    /** The random key of the fingerprint hash, once read or created. */
    private saltValue: Promise<Buffer> | undefined;
    /** The hashed configuration of each provider, once read. */
    private readonly hashes = new WeakMap<ITokenProvider, Promise<string>>();
    /** When each token was issued (or saved), for the refresh margin. */
    private readonly issued = new WeakMap<IToken, number>();

    /**
     * Creates a store.
     *
     * @param options - The directory, freshness window and test hooks.
     */
    public constructor(options: ITokenStoreOptions) {
        this.options = options;
        this.tokensDirectory = join(options.directory, 'tokens');
        this.clock = options.clock ?? Date.now;
        this.log = options.log ?? LOGGER.child('auth');
        KEYED_HASHES.set(this, async (text) => this.keyedHash(text));
    }

    /**
     * Gets a fresh token, acquiring or refreshing it when needed.
     *
     * @remarks
     * With `options.rejected`, this is a compare-and-refresh: a cached token that the predicate
     * matches (one that a server has refused) is renewed, but a newer token that another caller,
     * worker or process has already obtained is returned as it is. So concurrent callers that
     * were refused the same token renew it once.
     *
     * @param identity - The identity name.
     * @param credential - The credential name.
     * @param provider - The provider that can mint the token.
     * @param options - Which cached token, if any, must not be returned.
     * @returns A token that is fresh according to `refreshBefore`.
     * @throws Error for an unsafe identity or credential name, or when the provider fails.
     */
    public async get(
        identity: string,
        credential: string,
        provider: ITokenProvider,
        options: ITokenStoreGetOptions = {},
    ): Promise<IToken> {
        const key = await this.keyFor(identity, credential, provider);
        const rejected = options.rejected ?? nothingRejected;
        for (;;) {
            const pending = this.inFlight.get(key);
            if (pending === undefined) {
                break;
            }
            const token = await pending;
            if (!rejected(token)) {
                return token;
            }
        }
        const work = this.load(key, provider, rejected).finally(() => {
            if (this.inFlight.get(key) === work) {
                this.inFlight.delete(key);
            }
        });
        this.inFlight.set(key, work);
        return work;
    }

    /**
     * Forgets a token, in memory and on disk, so that the next `get` acquires a new one.
     *
     * @remarks
     * Once this resolves, a later `get` neither joins nor reuses work that began before it. That
     * work is not cancelled: callers who were already waiting still receive its token, which is
     * not cached. Other processes keep a token that they hold already until it is refused or stale.
     *
     * @param identity - The identity name.
     * @param credential - The credential name.
     * @param provider - The provider the token came from.
     */
    public async invalidate(
        identity: string,
        credential: string,
        provider: ITokenProvider,
    ): Promise<void> {
        const key = await this.keyFor(identity, credential, provider);
        try {
            if (provider.persist) {
                await this.removeFile(key);
            }
        } finally {
            // Last, so that work which started during the file operations is outdated as well.
            this.memory.delete(key);
            this.inFlight.delete(key);
            this.invalidations.set(key, this.invalidationsOf(key) + 1);
        }
    }

    /**
     * Removes a token file, which may not exist.
     *
     * @param key - The cache key.
     */
    private async removeFile(key: string): Promise<void> {
        try {
            await retryTransientFs(async () => unlink(this.fileFor(key)));
        } catch (error) {
            if (!isMissingPathError(error)) {
                throw error;
            }
        }
    }

    /**
     * How often this store has invalidated a key.
     *
     * @param key - The cache key.
     * @returns The count.
     */
    private invalidationsOf(key: string): number {
        return this.invalidations.get(key) ?? 0;
    }

    /**
     * Builds the cache key `<identity>.<credential>.<fingerprint>`.
     *
     * @param identity - The identity name.
     * @param credential - The credential name.
     * @param provider - The provider whose configuration is hashed.
     * @returns The key, which is also the file name without its extension.
     */
    private async keyFor(
        identity: string,
        credential: string,
        provider: ITokenProvider,
    ): Promise<string> {
        assertSafeName('identity', identity);
        assertSafeName('credential', credential);
        let hash = this.hashes.get(provider);
        if (hash === undefined) {
            hash = this.hashOf(provider);
            this.hashes.set(provider, hash);
            // A secret that could not be read is asked for again.
            hash.catch(() => this.hashes.delete(provider));
        }
        return `${identity}.${credential}.${await hash}`;
    }

    /**
     * Hashes the configuration of a provider. {@link TokenStore.keyFor} does this once for each
     * provider, because its secrets may come from a slow place, such as a password manager.
     *
     * @param provider - The provider.
     * @returns The first 16 hex digits of the hash.
     */
    private async hashOf(provider: ITokenProvider): Promise<string> {
        const values = await resolveFingerprint(provider.fingerprint);
        const text = JSON.stringify([provider.kind, values]);
        // Only persisted tokens reach a file name, so only they need the keyed hash.
        return provider.persist
            ? this.keyedHash(text)
            : createHash('sha256').update(text).digest('hex').slice(0, 16);
    }

    /**
     * Hashes text with the store's secret salt, for names that reach the file system.
     *
     * @param text - The text to hash.
     * @returns The first 16 hex digits of the HMAC-SHA256.
     */
    private async keyedHash(text: string): Promise<string> {
        return createHmac('sha256', await this.salt())
            .update(text)
            .digest('hex')
            .slice(0, 16);
    }

    /**
     * Whether a token is fresh at the current time.
     *
     * @param token - The token.
     * @returns `true` when it does not expire within `refreshBefore`.
     */
    private isFresh(token: IToken): boolean {
        if (token.expiresAt === undefined) {
            return true;
        }
        const issuedAt = this.issued.get(token);
        // The margin never exceeds half the lifetime, so a new token is not renewed at once.
        const margin =
            issuedAt === undefined
                ? this.options.refreshBefore
                : Math.min(this.options.refreshBefore, Math.max(token.expiresAt - issuedAt, 0) / 2);
        return token.expiresAt - margin > this.clock();
    }

    /**
     * Reads the fingerprint salt, creating it once (atomically) when it does not exist.
     *
     * @returns The 32 random bytes.
     */
    private async salt(): Promise<Buffer> {
        this.saltValue ??= this.loadSalt();
        return this.saltValue;
    }

    /**
     * Loads `<directory>/.salt`, creating it first when it does not exist. Of several processes that
     * create it at once, one wins and the others read its salt.
     *
     * @returns The salt.
     * @throws Error when the file does not hold a salt, saying how to put that right.
     */
    private async loadSalt(): Promise<Buffer> {
        await this.prepare();
        const path = join(this.options.directory, '.salt');
        const deadline = Date.now() + SALT_TIMEOUT;
        for (;;) {
            const text = await readTextIfPresent(path);
            const salt = Buffer.from(text?.trim() ?? '', 'hex');
            if (salt.length === SALT_LENGTH) {
                return salt;
            }
            if (text === undefined) {
                await createExclusive(path, randomBytes(SALT_LENGTH).toString('hex'));
            } else if (Date.now() > deadline) {
                throw new Error(
                    `The file "${path}" is damaged. Delete the folder "${this.options.directory}" ` +
                        'and run the tests again: it holds only saved logins and tokens.',
                );
            } else {
                // Without hard links, another process may still be writing it.
                await sleep(SALT_POLL);
            }
        }
    }

    /**
     * The path of the token file for a key.
     *
     * @param key - The cache key.
     * @returns The path.
     */
    private fileFor(key: string): string {
        return join(this.tokensDirectory, `${key}.json`);
    }

    /**
     * Finds a token in memory or on disk, or gets one from the provider under the lock.
     *
     * @param key - The cache key.
     * @param provider - The provider.
     * @param rejected - Matches a cached token that must be renewed rather than returned.
     * @returns A fresh token.
     */
    private async load(
        key: string,
        provider: ITokenProvider,
        rejected: (token: IToken) => boolean,
    ): Promise<IToken> {
        /**
         * Keeps a token only when it is fresh and not refused.
         *
         * @param token - A cached token, if any.
         * @returns The token, or `undefined` when it cannot be returned.
         */
        const usable = (token: IToken | undefined): IToken | undefined =>
            token !== undefined && this.isFresh(token) && !rejected(token) ? token : undefined;
        const began = this.invalidationsOf(key);
        /**
         * Caches a token in memory, unless the key has been invalidated since this work began.
         *
         * @param token - The token.
         */
        const remember = (token: IToken): void => {
            if (this.invalidationsOf(key) === began) {
                this.memory.set(key, token);
            }
        };
        const cached = this.memory.get(key);
        const fromMemory = usable(cached);
        if (fromMemory !== undefined) {
            return fromMemory;
        }
        if (!provider.persist) {
            const token = await this.renew(provider, cached);
            remember(token);
            return token;
        }
        await this.prepare();
        const onDisk = usable(await this.read(key));
        if (onDisk !== undefined) {
            remember(onDisk);
            return onDisk;
        }
        const release = await this.lock(key);
        try {
            // Another process may have renewed the token while this one waited for the lock.
            const latest = await this.read(key);
            const current = usable(latest);
            if (current !== undefined) {
                remember(current);
                return current;
            }
            // What was cached must not be refreshed if it was invalidated during that wait.
            const previous = this.invalidationsOf(key) === began ? cached : undefined;
            const token = await this.renew(provider, latest ?? previous);
            remember(token);
            if (this.invalidationsOf(key) === began) {
                await this.write(key, token);
            }
            return token;
        } finally {
            await release();
        }
    }

    /**
     * Refreshes a stale token when the provider can, otherwise acquires a new one.
     *
     * @param provider - The provider.
     * @param stale - The previous token, if any.
     * @returns The new token. The caller decides whether it may be cached.
     * @throws Error when the provider fails or exceeds `renewTimeout`.
     */
    private async renew(provider: ITokenProvider, stale: IToken | undefined): Promise<IToken> {
        const timeout = this.options.renewTimeout ?? DEFAULT_RENEW_TIMEOUT;
        const controller = new AbortController();
        const context = {
            fetch: this.options.fetch ?? globalThis.fetch,
            log: this.log,
            now: this.clock,
            signal: controller.signal,
        };
        let timer: ReturnType<typeof setTimeout> | undefined;
        const expired = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
                const error = new Error(`The token request timed out after ${String(timeout)} ms.`);
                controller.abort(error);
                reject(error);
            }, timeout);
        });
        // The async wrapper turns a synchronous throw into a rejection, so the timer is cleared.
        const work = (async () =>
            stale !== undefined && provider.refresh !== undefined
                ? provider.refresh(stale, context)
                : provider.acquire(context))();
        // A provider that ignores the signal may still settle later; that must not be unhandled.
        work.catch(() => undefined);
        let token: IToken;
        try {
            token = await Promise.race([work, expired]);
        } finally {
            clearTimeout(timer);
        }
        this.issued.set(token, this.clock());
        return token;
    }

    /**
     * Creates the private directory and its `.gitignore` once.
     *
     * @returns A promise that resolves when the directory is ready.
     */
    private async prepare(): Promise<void> {
        this.prepared ??= preparePrivateDirectory(this.options.directory, 'tokens').then(
            () => undefined,
        );
        return this.prepared;
    }

    /**
     * Reads a token file, ignoring files that are missing, corrupt or of an unknown version.
     *
     * @param key - The cache key.
     * @returns The token, or `undefined`.
     */
    private async read(key: string): Promise<IToken | undefined> {
        let parsed: unknown;
        try {
            parsed = JSON.parse(await readFile(this.fileFor(key), 'utf8'));
        } catch (error) {
            if (!isMissingPathError(error)) {
                this.log.debug('Ignoring an unreadable token file.');
            }
            return undefined;
        }
        const candidate = isRecord(parsed) ? parsed['token'] : undefined;
        if (!isRecord(parsed) || parsed['version'] !== FILE_VERSION || !isToken(candidate)) {
            this.log.debug('Ignoring a token file with an unknown format.');
            return undefined;
        }
        const savedAt = parsed['savedAt'];
        if (typeof savedAt === 'number') {
            this.issued.set(candidate, savedAt);
        }
        return candidate;
    }

    /**
     * Writes a token file atomically with mode `0o600`.
     *
     * @param key - The cache key.
     * @param token - The token to save.
     */
    private async write(key: string, token: IToken): Promise<void> {
        const target = this.fileFor(key);
        const content = JSON.stringify({
            version: FILE_VERSION,
            token,
            savedAt: this.clock(),
        });
        await writeFileAtomic(target, content, { mode: 0o600 });
    }

    /**
     * Takes the cross-process lock for a key.
     *
     * @param key - The cache key.
     * @returns A function that releases the lock.
     * @throws Error when the lock cannot be taken before the timeout.
     */
    private async lock(key: string): Promise<() => Promise<void>> {
        return acquireLock(`${this.fileFor(key)}.lock`, {
            staleAfter: this.options.lockStaleAfter ?? DEFAULT_LOCK_STALE_AFTER,
            timeout: this.options.lockTimeout ?? DEFAULT_LOCK_TIMEOUT,
            clock: this.clock,
            log: this.log,
            label: 'token',
        });
    }
}
