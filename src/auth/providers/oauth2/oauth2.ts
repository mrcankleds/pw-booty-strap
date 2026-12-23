/**
 * Token providers for the OAuth 2.0 grants: client credentials, password, refresh token and JWT
 * bearer. Each function returns a token provider to use as an identity's `token`.
 *
 * @example
 * Client credentials, for tests that sign in as a service rather than a person:
 *
 * ```ts
 * import { defineIdentities, env, oauth2 } from 'pw-booty-strap/auth';
 *
 * export const IDENTITIES = defineIdentities({
 *     service: {
 *         token: oauth2.clientCredentials({
 *             tokenUrl: 'https://login.example.com/oauth2/token',
 *             clientId: 'test-runner',
 *             clientSecret: env('CLIENT_SECRET'),
 *         }),
 *     },
 * });
 * ```
 *
 * @module
 */

import type { IJwtProvider } from '../jwt.ts';
import type { ITokenProvider, TSecret } from '../../types.ts';
import { OAuth2Provider, type TOAuth2Options } from './OAuth2Provider.ts';

/**
 * Options for {@link password}.
 */
export type TOAuth2PasswordOptions = TOAuth2Options & {
    /** The resource owner's username. */
    readonly username: TSecret;
    /** The resource owner's password. */
    readonly password: TSecret;
};

/**
 * Options for {@link refreshToken}.
 */
export type TOAuth2RefreshTokenOptions = TOAuth2Options & {
    /** A long-lived refresh token to start from. */
    readonly refreshToken: TSecret;
};

/**
 * Options for {@link jwtBearer}.
 */
export type TOAuth2JwtBearerOptions = TOAuth2Options & {
    /** The signed assertion, as a literal or a `jwt()` provider that mints one per request. */
    readonly assertion: string | IJwtProvider;
};

/**
 * The client credentials grant, for machine-to-machine access.
 *
 * @param options - The endpoint, client and request options.
 * @returns A persisted token provider.
 */
export function clientCredentials(options: TOAuth2Options): ITokenProvider {
    return new OAuth2Provider('oauth2.clientCredentials', options, {
        params: { grant_type: 'client_credentials' },
        fingerprint: [],
    });
}

/**
 * The resource owner password grant, for test tenants that still allow it.
 *
 * @param options - The endpoint, client, username and password.
 * @returns A persisted token provider.
 */
export function password(options: TOAuth2PasswordOptions): ITokenProvider {
    return new OAuth2Provider('oauth2.password', options, {
        params: { grant_type: 'password', username: options.username, password: options.password },
        fingerprint: [options.username, options.password],
    });
}

/**
 * The refresh token grant, to bootstrap from a long-lived refresh token.
 *
 * @param options - The endpoint, client and refresh token.
 * @returns A persisted token provider.
 */
export function refreshToken(options: TOAuth2RefreshTokenOptions): ITokenProvider {
    return new OAuth2Provider('oauth2.refreshToken', options, {
        params: { grant_type: 'refresh_token', refresh_token: options.refreshToken },
        fingerprint: [options.refreshToken],
    });
}

/**
 * The JWT bearer assertion grant (RFC 7523), for service accounts.
 *
 * @param options - The endpoint, client and assertion.
 * @returns A persisted token provider.
 */
export function jwtBearer(options: TOAuth2JwtBearerOptions): ITokenProvider {
    const { assertion } = options;
    return new OAuth2Provider('oauth2.jwtBearer', options, {
        params: {
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: typeof assertion === 'string' ? assertion : async () => assertion.sign(),
        },
        fingerprint: typeof assertion === 'string' ? [assertion] : assertion.fingerprint,
    });
}
