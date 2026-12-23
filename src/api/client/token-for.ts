// Decides which of an identity's tokens belongs to an API. The generated `auth.ts` files use it.

import type { IIdentityHandle } from '../types/index.ts';

/**
 * Finds which of an identity's credentials belongs to an API: the one named after the API, or else
 * the main `token`.
 *
 * @param identity - The identity.
 * @param api - The API's name in the config.
 * @returns The credential's name, or `undefined` when the identity has none for this API.
 *
 * @internal
 */
export function credentialNameFor(identity: IIdentityHandle, api: string): string | undefined {
    return [api, 'default'].find((name) => identity.hasToken(name));
}

/**
 * Whether an identity has a token that {@link tokenFor} would give an API.
 *
 * @param identity - The identity.
 * @param api - The API's name in the config.
 * @returns `true` for a credential named after the API, or a main `token`.
 *
 * @internal
 */
export function hasTokenFor(identity: IIdentityHandle, api: string): boolean {
    return credentialNameFor(identity, api) !== undefined;
}

/**
 * Returns an identity's token for one API: the credential named after the API, or else the
 * identity's main `token`.
 *
 * @remarks
 * It tells nobody apart from somebody without a token, so that `??` lends a token from the environment
 * only to calls that run as nobody. Otherwise, a test as a customer could act with the
 * administrator's token.
 *
 * An identity with only a main `token` gives it to every API. Where APIs belong to different
 * owners, declare one credential per API instead, so that no API is sent another's token.
 *
 * @example
 * ```ts
 * // In the identities file: one user, with a token for each API.
 * const IDENTITIES = defineIdentities({
 *     admin: { credentials: { shop: staticToken(env('SHOP')), delivery: staticToken(env('DELIVERY')) } },
 * });
 *
 * // In tests/api/shop/auth.ts: an environment variable for calls that run as nobody.
 * export const AUTH: TApiAuth<'bearerAuth'> = {
 *     bearerAuth: async ({ identity }) =>
 *         (await tokenFor(identity, 'shop')) ?? process.env['SHOP_BEARER_AUTH'] ?? '',
 * };
 * ```
 *
 * @param identity - The identity that a call runs as, or `undefined` for none.
 * @param api - The API's name in the config, such as `shop`.
 * @returns The token, an empty string when the identity has none for this API, or `undefined` without
 *   an identity.
 *
 * @public
 */
export async function tokenFor(
    identity: IIdentityHandle | undefined,
    api: string,
): Promise<string | undefined> {
    if (identity === undefined) {
        return undefined;
    }
    const credential = credentialNameFor(identity, api);
    return credential === undefined ? '' : identity.token(credential);
}
