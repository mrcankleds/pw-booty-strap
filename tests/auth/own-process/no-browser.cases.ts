// API tests of a project whose machine has no browser. Run by `no-browser.spec.ts`, never on their own.

import { createApiTest } from '../../../src/api/index.ts';
import { defineIdentities, staticToken, uiLogin } from '../../../src/auth/index.ts';
import { TEAM_API } from '../../api/.generated/team/index.ts';
import { startServer } from '../../../src/lib/testing/start-server.ts';

const { origin: ORIGIN } = await startServer((incoming, outgoing) => {
    outgoing.writeHead(200, { 'content-type': 'text/plain' });
    outgoing.end(incoming.headers.authorization ?? 'nobody');
});

const { test, expect } = createApiTest(
    { team: { ...TEAM_API, baseUrl: ORIGIN } },
    {
        identities: defineIdentities(
            {
                robot: { token: staticToken('robot-token') },
                shopper: {
                    storageState: uiLogin(async ({ page }) => {
                        await page.goto('/login');
                    }),
                },
            },
            { directory: process.env['NO_BROWSER_DIRECTORY'] ?? '', defaultApiIdentity: 'robot' },
        ),
        cleanUp: true,
    },
);
test.use({ baseURL: ORIGIN });

test('calls the API', async ({ api, auth, request }) => {
    const { status } = await api.team.endpoint('/members').get.raw();
    expect(status).toBe(200);
    const headers = { authorization: await auth.header() };
    expect(await (await request.get('/', { headers })).text()).toBe('Bearer robot-token');
});

test('opens a page', async ({ page }) => {
    await page.goto('/');
});
