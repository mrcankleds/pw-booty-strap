// Child process for the multi-process lock test: asks the store for one token and prints it.

import { writeSync } from 'node:fs';
import { oauth2 } from '../providers/oauth2/index.ts';
import { TokenStore } from '../runtime/token-store/TokenStore.ts';

/** The token endpoint, passed by the parent test. */
const TOKEN_URL = process.env['RACE_TOKEN_URL'];

/** The shared identities directory, passed by the parent test. */
const DIRECTORY = process.env['RACE_DIRECTORY'];
if (TOKEN_URL === undefined || DIRECTORY === undefined) {
    throw new Error('Missing race settings.');
}

/** An access token that a server refused, for the compare-and-refresh race. Optional. */
const REJECTED = process.env['RACE_REJECTED'];

/** A store that stays silent. */
const STORE = new TokenStore({
    directory: DIRECTORY,
    refreshBefore: 0,
    log: { debug: () => undefined, warn: () => undefined },
});

/** The token that every racing process should end up with. */
const TOKEN = await STORE.get(
    'admin',
    'default',
    oauth2.clientCredentials({
        tokenUrl: TOKEN_URL,
        clientId: 'race',
        clientSecret: 'race-secret',
    }),
    { rejected: REJECTED === undefined ? undefined : (token) => token.accessToken === REJECTED },
);
writeSync(1, TOKEN.accessToken);
