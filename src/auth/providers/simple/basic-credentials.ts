// A provider for HTTP Basic credentials.

import { makeToken, resolveSecret } from '../../internal/shared.ts';
import type { IToken, ITokenProvider, TSecret } from '../../types.ts';

/**
 * Options for {@link basicCredentials}.
 */
export interface IBasicCredentialsOptions {
    /** The username. */
    readonly username: TSecret;
    /** The password. */
    readonly password: TSecret;
}

/**
 * Supplies HTTP Basic credentials.
 *
 * @remarks
 * The token is `username:password` with type `Basic`; the fetch adapter does the base64 encoding.
 * It never expires and is not persisted.
 *
 * @example
 * ```ts
 * import { basicCredentials, defineIdentities, env } from 'pw-booty-strap/auth';
 *
 * export const IDENTITIES = defineIdentities({
 *     admin: {
 *         token: basicCredentials({ username: 'admin', password: env('ADMIN_PASSWORD') }),
 *     },
 * });
 * ```
 *
 * @param options - The username and password.
 * @returns A memory-only token provider.
 */
export function basicCredentials(options: IBasicCredentialsOptions): ITokenProvider {
    return {
        kind: 'basicCredentials',
        fingerprint: [options.username, options.password],
        persist: false,
        async acquire(): Promise<IToken> {
            const username = await resolveSecret(options.username, 'basic username');
            const password = await resolveSecret(options.password, 'basic password');
            return makeToken({ accessToken: `${username}:${password}`, tokenType: 'Basic' });
        },
    };
}
