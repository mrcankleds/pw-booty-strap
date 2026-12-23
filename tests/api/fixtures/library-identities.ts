// The people of the library. `generate-fixture.ts` copies them to where a user keeps them.
import { defineIdentities, staticToken } from 'pw-booty-strap/auth';

/** Everybody that the tests can run as. */
export const IDENTITIES = defineIdentities(
    {
        librarian: { token: staticToken('librarian') },
        author: { token: staticToken('author') },
        /** Can sign in, and may change nothing. */
        reader: { token: staticToken('reader') },
        /** Cannot sign in. */
        passerby: {},
    },
    { defaultApiIdentity: 'librarian' },
);
