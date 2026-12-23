// The credentials of the library API. `generate-fixture.ts` copies them to where a user keeps them.
import { tokenFor, type TApiAuth } from 'pw-booty-strap/api';

/** Credentials for the library API, one per security scheme in its spec. */
export const AUTH: TApiAuth<'token'> = {
    token: async ({ identity }) => (await tokenFor(identity, 'library')) ?? '',
};
