// What a page sees when it saves something, clean-up is on and the API answers with a redirect. It
// is here and not in `tests/api`, because browsers differ in this and this suite runs in all three.

import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { CreationLog } from '../../src/api/playwright/clean-up/CreationLog.ts';
import { CreationTracker } from '../../src/api/playwright/clean-up/CreationTracker.ts';
import { trackPages } from '../../src/api/playwright/clean-up/index.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';
import { TEAM_API } from '../api/.generated/team/index.ts';

const SERVER = createServer(({ method, url }, response) => {
    if (method === 'POST') {
        response.writeHead(303, { location: `${String(url)}/ada` }).end();
        return;
    }
    response.writeHead(200, { 'content-type': url === '/' ? 'text/html' : 'application/json' });
    response.end(url === '/' ? '<!doctype html><title>Members</title>' : '{"uuid":"ada"}');
});
let folder = '';
let baseUrl = '';

test.beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'pb-page-redirects-'));
    SERVER.listen(0, '127.0.0.1');
    await once(SERVER, 'listening');
    const address = SERVER.address();
    baseUrl = `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
});

test.afterAll(async () => {
    SERVER.closeAllConnections();
    SERVER.close();
    await removeFolder(folder);
});

test('a page follows a redirect after a save, and clean-up knows the item', async ({ page }) => {
    const log = await CreationLog.create(folder);
    const tracker = new CreationTracker(log, { team: { ...TEAM_API, baseUrl } });
    const finish = await trackPages(page.context(), tracker, '');
    await page.goto(baseUrl);

    const answer = await page.evaluate(async () => {
        const response = await fetch('/members', { method: 'POST', body: '{}' });
        return { url: new URL(response.url).pathname, body: await response.text() };
    });
    await finish();

    expect(answer).toEqual({ url: '/members/ada', body: '{"uuid":"ada"}' });
    expect(tracker.open).toMatchObject([{ endpoint: '/members', identifiers: { uuid: 'ada' } }]);
});
