import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiTest } from '../../src/api/index.ts';
import { defineIdentities, staticToken } from '../../src/auth/index.ts';
import { TEAM_API } from '../api/.generated/team/index.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

/** The settings of the project that each request came with. */
const SEEN: string[] = [];
const SITE = createServer(({ headers }, outgoing) => {
    SEEN.push(`${String(headers['x-tenant'])} ${String(headers['user-agent'])}`);
    outgoing.writeHead(200, { 'content-type': 'application/json' });
    outgoing.end('[]');
});
await new Promise<void>((resolve) => {
    SITE.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SITE.address();
const PORT = typeof ADDRESS === 'object' ? ADDRESS?.port : undefined;
const DIRECTORY = await mkdtemp(join(tmpdir(), 'pb-request-settings-'));

const { test, expect } = createApiTest(
    { team: { ...TEAM_API, baseUrl: `http://127.0.0.1:${String(PORT)}` } },
    {
        identities: defineIdentities(
            { reader: { token: staticToken('reader') }, writer: { token: staticToken('writer') } },
            { directory: join(DIRECTORY, 'auth'), defaultApiIdentity: 'reader' },
        ),
    },
);

test.use({ extraHTTPHeaders: { 'x-tenant': 'north' }, userAgent: 'our-tests' });

test.beforeAll(async ({ api, apiAs }) => {
    await api.team.endpoint('/members').get.raw();
    await apiAs('writer').team.endpoint('/members').get.raw();
});

test.afterAll(async () => {
    SITE.close();
    await removeFolder(DIRECTORY);
});

test('every identity calls with the settings of the project, in hooks too', async ({ apiAs }) => {
    await apiAs('writer').team.endpoint('/members').get.raw();
    // Two from the hook, one from here.
    expect(SEEN).toEqual(Array(3).fill('north our-tests'));
});
