// What a page sees when it saves something, clean-up is on and the API answers with a redirect. It
// is here and not in `tests/api`, because browsers differ in this and this suite runs in all three.

import { expect, test } from '@playwright/test';
import { CreationLog } from '../../src/api/playwright/clean-up/CreationLog.ts';
import { CreationTracker } from '../../src/api/playwright/clean-up/CreationTracker.ts';
import { trackPages } from '../../src/api/playwright/clean-up/index.ts';
import { temporaryFolder } from '../../src/lib/testing/temporary-folder.ts';
import { TEAM_API } from '../api/.generated/team/index.ts';
import { startServer } from '../../src/lib/testing/start-server.ts';

const { origin: ORIGIN } = await startServer(({ method, url }, response) => {
    if (method === 'POST') {
        response.writeHead(303, { location: `${String(url)}/ada` }).end();
        return;
    }
    response.writeHead(200, { 'content-type': url === '/' ? 'text/html' : 'application/json' });
    response.end(url === '/' ? '<!doctype html><title>Members</title>' : '{"uuid":"ada"}');
});
let folder = '';

test.beforeAll(async () => {
    folder = await temporaryFolder('pb-page-redirects-');
});

test('a page follows a redirect after a save, and clean-up knows the item', async ({ page }) => {
    const log = await CreationLog.create(folder);
    const tracker = new CreationTracker(log, { team: { ...TEAM_API, baseUrl: ORIGIN } });
    const finish = await trackPages(page.context(), tracker, '');
    await page.goto(ORIGIN);

    const answer = await page.evaluate(async () => {
        const response = await fetch('/members', { method: 'POST', body: '{}' });
        return { url: new URL(response.url).pathname, body: await response.text() };
    });
    await finish();

    expect(answer).toEqual({ url: '/members/ada', body: '{"uuid":"ada"}' });
    expect(tracker.open).toMatchObject([{ endpoint: '/members', identifiers: { uuid: 'ada' } }]);
});
