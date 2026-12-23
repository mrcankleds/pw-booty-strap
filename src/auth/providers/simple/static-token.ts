// A provider for tokens that already exist.

import { issueToken } from '../token.ts';
import { resolveSecret } from '../../internal/shared.ts';
import type { IToken, ITokenLifetimeOptions, ITokenProvider, TSecret } from '../../types.ts';

/**
 * Wraps a pre-issued token such as a personal access token, an API key or a long-lived JWT.
 *
 * @remarks
 * When the token is a JWT with an `exp` claim, that is used as its expiry (decoded, never
 * verified). The token is not persisted, because it already lives in your environment.
 *
 * @example
 * ```ts
 * import { defineIdentities, env, staticToken } from 'pw-booty-strap/auth';
 *
 * export const IDENTITIES = defineIdentities({
 *     viewer: { token: staticToken(env('VIEWER_TOKEN')) },
 * });
 * ```
 *
 * @param secret - The token, or a getter such as `env('API_TOKEN')`.
 * @param options - The token type and fallback lifetime.
 * @returns A memory-only token provider.
 */
export function staticToken(secret: TSecret, options: ITokenLifetimeOptions = {}): ITokenProvider {
    return {
        kind: 'staticToken',
        fingerprint: [secret, options.tokenType, options.maxAge],
        persist: false,
        async acquire(context): Promise<IToken> {
            const accessToken = await resolveSecret(secret, 'static token');
            return issueToken({ accessToken }, options, context);
        },
    };
}
