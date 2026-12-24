import { createServer, type Server } from 'node:http';
import { test as base, expect } from '@playwright/test';
import { withIdentities } from 'pw-booty-strap/auth';
import { IDENTITIES } from './identities.js';

// `test` is Playwright's test plus an `auth` fixture for the API identity. Pick another with
// `test.use({ identity: { api: 'service' } })`. With --api, the generated tests/api/index.ts does
// the same.
const test = withIdentities(base, IDENTITIES);

// A local server stands in for your API, so this test passes offline without real credentials.
// Delete this file when you replace the `demo` identity.
let server: Server;
let baseUrl = '';

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const allowed = request.headers.authorization === 'Bearer demo-token';
    response.writeHead(allowed ? 200 : 401, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: allowed }));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('No TCP port.');
  }
  baseUrl = `http://127.0.0.1:${String(address.port)}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

test('requests carry the identity token', async ({ request, auth }) => {
  const response = await request.get(`${baseUrl}/me`, {
    headers: { authorization: await auth.header() },
  });

  expect(response.ok()).toBe(true);
});

test('another identity is read with auth.as', async ({ auth }) => {
  expect(await auth.as('demo').header()).toBe('Bearer demo-token');
});
