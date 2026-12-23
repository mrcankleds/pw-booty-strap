// The escape hatch for tokens that no other provider covers.

import type { IToken, ITokenProvider, ITokenProviderContext } from '../../types.ts';

/**
 * Options for {@link customToken} that apply whether or not the token is persisted.
 */
export interface ICustomTokenOptions {
    /** Renews a token. Without it, an expired token is replaced by calling `acquire` again. */
    readonly refresh?: (token: IToken, context: ITokenProviderContext) => Promise<IToken>;
    /** Whether workers share the token through the file cache. Defaults to `false`. */
    readonly persist?: boolean;
    /**
     * Values that identify the configuration, so that changing them invalidates cached tokens.
     * Required, and non-empty, when `persist` is true.
     */
    readonly fingerprint?: readonly unknown[];
}

/**
 * Options for a token that is kept in memory only.
 */
export interface IMemoryCustomTokenOptions extends ICustomTokenOptions {
    /** Not persisted. */
    readonly persist?: false;
}

/**
 * Options for a token that workers share through the file cache. A fingerprint is mandatory, so
 * that a changed configuration can never be served a token that was cached for another one.
 */
export interface IPersistedCustomTokenOptions extends ICustomTokenOptions {
    /** Share the token through the file cache. */
    readonly persist: true;
    /** At least one value that identifies the configuration. */
    readonly fingerprint: readonly [unknown, ...unknown[]];
}

/**
 * Creates a provider from your own acquisition function.
 *
 * @example
 * ```ts
 * import { customToken, defineIdentities } from 'pw-booty-strap/auth';
 *
 * export const IDENTITIES = defineIdentities({
 *     admin: {
 *         token: customToken(async ({ fetch }) => {
 *             const response = await fetch('https://login.example.com/token', { method: 'POST' });
 *             return { accessToken: await response.text(), tokenType: 'Bearer' };
 *         }),
 *     },
 * });
 * ```
 *
 * @param acquire - Returns a fresh token.
 * @param options - Optional refresh, persistence and fingerprint. `persist: true` needs a
 *   non-empty `fingerprint`.
 * @returns A token provider.
 * @throws Error when `persist` is true and the fingerprint is missing or empty.
 */
export function customToken(
    acquire: (context: ITokenProviderContext) => Promise<IToken>,
    options: IMemoryCustomTokenOptions | IPersistedCustomTokenOptions = {},
): ITokenProvider {
    const fingerprint = options.fingerprint ?? [];
    if (options.persist === true && fingerprint.length === 0) {
        throw new Error(
            'customToken with `persist: true` needs a non-empty `fingerprint`, so that cached ' +
                'tokens are never reused after the configuration changes.',
        );
    }
    return {
        kind: 'customToken',
        fingerprint,
        persist: options.persist ?? false,
        acquire,
        ...(options.refresh === undefined ? {} : { refresh: options.refresh }),
    };
}
