import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '../../log/Logger.ts';
import { FakeOAuthServer } from '../testing/FakeOAuthServer.ts';
import { oauth2 } from '../providers/oauth2/index.ts';
import { staticToken } from '../providers/simple/index.ts';
import { TokenStore } from './token-store/index.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

let directory: string;
let server: FakeOAuthServer;
beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'pb logging-'));
});
afterEach(async () => {
    await server.stop();
    await removeFolder(directory);
});

describe('logging', () => {
    test('debug output never contains secrets, tokens or query strings', async () => {
        const lines: string[] = [];
        const logger = new Logger({
            level: 'debug',
            sink: { out: (l) => lines.push(l), err: (l) => lines.push(l) },
        });
        server = await FakeOAuthServer.start((request) =>
            request.body.includes('wrong')
                ? { status: 400, json: { error: 'invalid_grant' } }
                : {
                      json: {
                          access_token: 'ACCESS-TOKEN-VALUE',
                          refresh_token: 'REFRESH-TOKEN-VALUE',
                          expires_in: 1,
                      },
                  },
        );
        const store = new TokenStore({ directory, refreshBefore: 0, log: logger.child('auth') });
        const provider = oauth2.clientCredentials({
            clientId: 'public-id',
            clientSecret: 'CLIENT-SECRET-VALUE',
            tokenUrl: `${server.origin}/token?api_key=QUERY-SECRET`,
        });
        await store.get('admin', 'default', provider);
        await new Promise((resolve) => {
            setTimeout(resolve, 1100);
        });
        await store.get('admin', 'default', provider);
        await oauth2
            .password({
                clientId: 'c',
                tokenUrl: `${server.origin}/t`,
                username: 'wrong',
                password: 'PASSWORD-VALUE',
            })
            .acquire({ fetch: globalThis.fetch, log: logger.child('auth') })
            .catch(() => undefined);
        await store.get('admin', 'static', staticToken('STATIC-TOKEN-VALUE'));
        expect(lines.length).toBeGreaterThan(0);
        const output = lines.join('\n');
        for (const secret of [
            'ACCESS-TOKEN',
            'REFRESH-TOKEN',
            'CLIENT-SECRET',
            'QUERY-SECRET',
            'PASSWORD-VALUE',
            'STATIC-TOKEN',
            'api_key',
            'client_secret',
        ]) {
            expect(output).not.toContain(secret);
        }
    });
});
