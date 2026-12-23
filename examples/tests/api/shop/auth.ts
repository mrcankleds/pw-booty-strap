// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// Each value returns a credential: an API key, a bearer token, or 'user:password' for basic auth.
import { tokenFor, type TApiAuth } from 'pw-booty-strap/api';

/** Credentials for the shop API, one per security scheme in its spec. */
export const AUTH: TApiAuth<'bearerAuth'> = {
    bearerAuth: async ({ identity }) =>
        (await tokenFor(identity, 'shop')) ?? process.env['SHOP_BEARER_AUTH'] ?? '',
};
