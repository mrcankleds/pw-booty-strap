// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// Each value returns a credential: an API key, a bearer token, or 'user:password' for basic auth.
import { tokenFor, type TApiAuth } from 'pw-booty-strap/api';

/** Credentials for the reviews API, one per security scheme in its spec. */
export const AUTH: TApiAuth<'token'> = {
    token: async ({ identity }) =>
        (await tokenFor(identity, 'reviews')) ?? process.env['REVIEWS_TOKEN'] ?? '',
};
