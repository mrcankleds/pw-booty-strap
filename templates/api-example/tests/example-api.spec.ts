import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test } from './api/index.js';
import { TAGS } from './tags.js';

test.use({
  // A small server stands in for the example API, so this test passes offline. Delete this file when
  // you put your own API in playwright.config.ts: its tests need only the part below.
  apiBaseUrls: async ({}, use) => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: true }));
    });
    await once(server.listen(0, '127.0.0.1'), 'listening');
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('No TCP port.');
    }
    await use({ example: `http://127.0.0.1:${String(address.port)}` });
    server.close();
  },
});

test('the status endpoint is typed and validated', { tag: [TAGS.layer.api] }, async ({ api }) => {
  const status = await api.example.endpoint('/status').get();

  expect(status.ok).toBe(true);
});
