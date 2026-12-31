// Resolves identities to tokens and storage states for one worker.

import { messageOf } from '../../lib/values/index.ts';
import type { Browser } from '@playwright/test';
import { LOGGER } from '../../log/index.ts';
import { StorageStateLogins } from './StorageStateLogins.ts';
import { TokenStore } from './token-store/index.ts';
import type {
    IAuthLogger,
    IIdentities,
    IIdentity,
    IIdentityHandle,
    IIdentityManager,
    IStorageStateLoginOptions,
    IToken,
    ITokenProvider,
    THandleOf,
    TIdentityMap,
    TIdentityName,
} from '../types.ts';

/**
 * Test hooks for {@link IdentityManager}.
 */
export interface IIdentityManagerOptions {
    /** The logger. Defaults to a child of the shared logger. */
    readonly log?: IAuthLogger;
    /** The clock in epoch milliseconds. Defaults to `Date.now`. */
    readonly clock?: () => number;
}

/**
 * Options for {@link IdentityManager.resolve}.
 */
export interface IResolveOptions {
    /**
     * Matches a token that a server has refused. When the cached token matches, it is renewed;
     * when another caller has already renewed it, the newer token is returned without contacting
     * the token endpoint again.
     */
    readonly rejected?: ((token: IToken) => boolean) | undefined;
}

/**
 * Turns a token into an `Authorization` header value. HTTP basic credentials are held as
 * `user:password` and are encoded here.
 *
 * @param token - The token.
 * @returns For example `Bearer eyJ…`.
 */
function headerOf(token: IToken): string {
    return token.tokenType.toLowerCase() === 'basic'
        ? `Basic ${Buffer.from(token.accessToken, 'utf8').toString('base64')}`
        : `${token.tokenType} ${token.accessToken}`;
}

/**
 * Resolves who a test runs as, for one worker.
 *
 * @remarks
 * Tokens come from a {@link TokenStore}, so persisted providers share their tokens with the other
 * workers and later runs, concurrent requests for one token share a single call, and a stale token
 * is refreshed with the provider's `refresh` (which falls back to acquiring a new one). Storage
 * states are produced by an identity's `storageState` provider and kept by
 * {@link StorageStateLogins}.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export class IdentityManager<TIdentities extends TIdentityMap = TIdentityMap>
    implements IIdentityManager<TIdentities>
{
    /** The declared identities and options. */
    private readonly declared: IIdentities<TIdentities>;
    /** The token cache. */
    private readonly store: TokenStore;
    /** The storage-state logins. */
    private readonly logins: StorageStateLogins;

    /**
     * Creates the manager.
     *
     * @param identities - What `defineIdentities` returned.
     * @param options - Test hooks.
     */
    public constructor(
        identities: IIdentities<TIdentities>,
        options: IIdentityManagerOptions = {},
    ) {
        this.declared = identities;
        const log = options.log ?? LOGGER.child('auth');
        const clock = options.clock ?? Date.now;
        this.store = new TokenStore({
            directory: identities.options.directory,
            refreshBefore: identities.options.refreshBefore,
            ...(identities.options.fetch === undefined ? {} : { fetch: identities.options.fetch }),
            ...(identities.options.renewTimeout === undefined
                ? {}
                : { renewTimeout: identities.options.renewTimeout }),
            log,
            clock,
        });
        this.logins = new StorageStateLogins({
            directory: identities.options.directory,
            store: this.store,
            log,
            clock,
        });
    }

    /**
     * Returns the handle of a named identity.
     *
     * @param name - The identity name.
     * @returns The handle.
     * @throws Error when the identity is not declared.
     */
    public handle<TName extends TIdentityName<TIdentities>>(
        name: TName,
    ): THandleOf<TIdentities, TName> {
        return this.handleOf(name);
    }

    /**
     * Builds a handle for a name that is only known to be a string.
     *
     * @param name - The identity name.
     * @returns The handle.
     * @throws Error when the identity is not declared.
     */
    private handleOf(name: string): IIdentityHandle {
        this.identityOf(name);
        return {
            name,
            token: async (credential = 'default', options = {}) =>
                this.readCredential(
                    name,
                    credential,
                    options.rejected,
                    (token) => token.accessToken,
                ),
            header: async (credential = 'default', options = {}) =>
                this.readCredential(name, credential, options.rejected, headerOf),
            invalidate: async (credential = 'default') => this.invalidate(name, credential),
            hasToken: (credential = 'default') => this.hasCredential(name, credential),
        };
    }

    /**
     * Resolves a credential and projects it to the value a handle returns.
     *
     * @param name - The identity name.
     * @param credential - The credential name.
     * @param rejected - The value a server refused, in the same projection; omit for no rejection.
     * @param project - Turns a token into the raw token or the formatted header.
     * @returns The projected value of the fresh token.
     * @throws Error for an unknown identity or credential, or when the provider fails.
     */
    private async readCredential(
        name: string,
        credential: string,
        rejected: string | undefined,
        project: (token: IToken) => string,
    ): Promise<string> {
        const token = await this.resolve(name, credential, {
            rejected: rejected === undefined ? undefined : (cached) => project(cached) === rejected,
        });
        return project(token);
    }

    /**
     * Returns a token that is fresh according to `refreshBefore`.
     *
     * @param name - The identity name.
     * @param credential - The credential name, `"default"` for the identity's `token`.
     * @param options - `rejected` renews only a cached token that a server has refused.
     * @returns The token.
     * @throws Error for an unknown identity or credential, or when the provider fails. The message
     *   names the identity, and `cause` is the provider's own error.
     */
    public async resolve(
        name: string,
        credential = 'default',
        options: IResolveOptions = {},
    ): Promise<IToken> {
        const provider = this.providerOf(name, credential);
        try {
            return await this.store.get(name, credential, provider, options);
        } catch (error) {
            const label = credential === 'default' ? 'token' : `credential "${credential}"`;
            const reason = messageOf(error);
            throw new Error(`The ${label} of the identity "${name}" is not available: ${reason}`, {
                cause: error,
            });
        }
    }

    /**
     * Discards a cached token, in memory and on disk.
     *
     * @remarks
     * Afterwards, `resolve` never joins work that began before this call.
     *
     * @param name - The identity name.
     * @param credential - The credential name.
     * @returns A promise that resolves when the token has been discarded.
     */
    public async invalidate(name: string, credential = 'default'): Promise<void> {
        await this.store.invalidate(name, credential, this.providerOf(name, credential));
    }

    /**
     * Returns the path of a fresh storage state file, logging in through the browser when the saved
     * one is missing or stale. See {@link StorageStateLogins}.
     *
     * @param name - The identity name.
     * @param openBrowser - Gives the browser to log in with. It is not called when a saved login is
     *   still good.
     * @param baseURL - The project's `baseURL`, if it has one.
     * @param options - The project's browser settings and the time that the login may take.
     * @returns The absolute file path, or `undefined` when the identity has no `storageState`.
     * @throws Error naming the identity and the failed step when the login fails or takes too long.
     */
    public async storageStateFor(
        name: TIdentityName<TIdentities>,
        openBrowser: () => Promise<Browser>,
        baseURL: string | undefined,
        options?: IStorageStateLoginOptions,
    ): Promise<string | undefined> {
        const provider = this.identityOf(name).storageState;
        return provider === undefined
            ? undefined
            : this.logins.fileFor({
                  identity: this.handleOf(name),
                  provider,
                  openBrowser,
                  baseURL,
                  options,
              });
    }

    /**
     * Looks up a declared identity.
     *
     * @param name - The identity name.
     * @returns The identity.
     * @throws Error when it is not declared.
     */
    private identityOf(name: string): IIdentity {
        const identity: IIdentity | undefined = Object.entries(this.declared.identities).find(
            ([declared]) => declared === name,
        )?.[1];
        if (identity === undefined) {
            const known = Object.keys(this.declared.identities).join(', ') || 'none';
            throw new Error(`Unknown identity "${name}". Declared identities: ${known}.`);
        }
        return identity;
    }

    /**
     * Finds the provider of one credential, if it is declared.
     *
     * @param name - The identity name.
     * @param credential - The credential name.
     * @returns The provider, or `undefined`.
     */
    private findProvider(name: string, credential: string): ITokenProvider | undefined {
        const identity = this.identityOf(name);
        return credential === 'default' && identity.token !== undefined
            ? identity.token
            : Object.entries(identity.credentials ?? {}).find(
                  ([declared]) => declared === credential,
              )?.[1];
    }

    /**
     * Whether an identity declares a credential.
     *
     * @param name - The identity name.
     * @param credential - The credential name.
     * @returns `true` when it does.
     */
    private hasCredential(name: string, credential: string): boolean {
        return this.findProvider(name, credential) !== undefined;
    }

    /**
     * Looks up the provider of one credential.
     *
     * @param name - The identity name.
     * @param credential - The credential name.
     * @returns The provider.
     * @throws Error when the identity does not declare that credential.
     */
    private providerOf(name: string, credential: string): ITokenProvider {
        const provider = this.findProvider(name, credential);
        if (provider === undefined) {
            throw new Error(`The identity "${name}" has no credential "${credential}".`);
        }
        return provider;
    }
}
