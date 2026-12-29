// Builds the tokens that the providers return, so the default type and the expiry rules live in one place.

import { decodeJwtExpiry } from './jwt.ts';
import { DEFAULT_TOKEN_TYPE, makeToken } from '../internal/shared.ts';
import type { ITokenFields } from '../internal/shared.ts';
import type { IToken, ITokenLifetimeOptions, ITokenProviderContext } from '../types.ts';

/**
 * Where a token's expiry may come from, in order of precedence.
 *
 * @internal
 */
interface IExpirySources {
    /**
     * The `expires_in` value of a raw OAuth 2.0 response, in seconds. It is the only duration in
     * seconds here, and is converted to milliseconds only when the expiry is chosen.
     */
    readonly expiresIn?: number | undefined;
    /** The expiry decoded from the token itself, in epoch milliseconds. */
    readonly decoded?: number | undefined;
    /** A fallback lifetime in milliseconds. */
    readonly maxAge?: number | undefined;
    /** The current time in epoch milliseconds. */
    readonly now: number;
}

/**
 * Chooses a token expiry: `expires_in`, then the JWT `exp`, then `maxAge`, otherwise none.
 *
 * @param sources - The candidate sources.
 * @returns The expiry in epoch milliseconds, or `undefined` for a non-expiring token.
 *
 * @internal
 */
function chooseExpiry(sources: IExpirySources): number | undefined {
    if (sources.expiresIn !== undefined && Number.isFinite(sources.expiresIn)) {
        return sources.now + sources.expiresIn * 1000;
    }
    if (sources.decoded !== undefined) {
        return sources.decoded;
    }
    if (sources.maxAge !== undefined) {
        return sources.now + sources.maxAge;
    }
    return undefined;
}

/**
 * What a provider learned about a token it acquired: the token fields, without the expiry, plus
 * the sources the expiry is chosen from.
 *
 * @internal
 */
export interface IIssuedToken
    extends Omit<ITokenFields, 'tokenType' | 'expiresAt'>,
        Pick<IExpirySources, 'expiresIn'> {
    /**
     * The token type the issuer reported, such as an OAuth 2.0 `token_type`. Wins over the
     * `tokenType` option; without either, the type is `Bearer`.
     */
    readonly tokenType?: string | undefined;
}

/**
 * Builds the token a provider returns: the type defaults to `Bearer`, and the expiry is chosen
 * from `expiresIn`, then the JWT `exp` claim (decoded, never verified), then the `maxAge` option.
 *
 * @example
 * ```ts
 * return issueToken({ accessToken }, options, context);
 * ```
 *
 * @param issued - The token and what the provider learned about its type and expiry.
 * @param options - The provider's `tokenType` and `maxAge` options.
 * @param context - The provider context, whose clock defaults to `Date.now`.
 * @returns The token, leaving out every field that is `undefined`.
 *
 * @internal
 */
export function issueToken(
    issued: IIssuedToken,
    options: ITokenLifetimeOptions,
    context: Pick<ITokenProviderContext, 'now'>,
): IToken {
    const { tokenType, expiresIn, ...fields } = issued;
    return makeToken({
        ...fields,
        tokenType: tokenType ?? options.tokenType ?? DEFAULT_TOKEN_TYPE,
        expiresAt: chooseExpiry({
            expiresIn,
            decoded: decodeJwtExpiry(fields.accessToken),
            maxAge: options.maxAge,
            now: (context.now ?? Date.now)(),
        }),
    });
}
