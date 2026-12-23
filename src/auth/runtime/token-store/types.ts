// The option types of the token store.

import type { IAuthLogger, IToken } from '../../types.ts';

/**
 * Options for {@link TokenStore}.
 */
export interface ITokenStoreOptions {
    /** The identities directory. Tokens go in its `tokens/` folder. */
    readonly directory: string;
    /** How long before expiry, in milliseconds, a token counts as stale. */
    readonly refreshBefore: number;
    /** The token request function. Defaults to `globalThis.fetch`. */
    readonly fetch?: typeof globalThis.fetch;
    /** The logger. Defaults to a child of the shared logger. */
    readonly log?: IAuthLogger;
    /** The clock in epoch milliseconds. Injectable for tests. Defaults to `Date.now`. */
    readonly clock?: () => number;
    /** After how long, in milliseconds, a lock file is treated as abandoned. Defaults to 30 000. */
    readonly lockStaleAfter?: number;
    /** How long, in milliseconds, to wait for a lock before giving up. Defaults to 60 000. */
    readonly lockTimeout?: number;
    /**
     * How long, in milliseconds, one acquire or refresh call may take. After that the provider's
     * `AbortSignal` is aborted and the request fails with a timeout error, whether or not the
     * provider honours the signal, so that the lock is released.
     *
     * @defaultValue `30000`
     */
    readonly renewTimeout?: number;
}

/**
 * Options for {@link TokenStore.get}.
 */
export interface ITokenStoreGetOptions {
    /**
     * Matches a cached token that a server has refused, so that it is renewed instead of being
     * returned. A token that does not match, such as one that another caller has already
     * renewed, is returned as usual.
     */
    readonly rejected?: ((token: IToken) => boolean) | undefined;
}
