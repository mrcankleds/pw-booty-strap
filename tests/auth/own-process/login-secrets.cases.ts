// Signs in through the browser by every route there is. Run by `login-secrets.spec.ts`, never on
// their own.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { createApiTest } from '../../../src/api/index.ts';
import { defineIdentities, staticToken, uiLogin } from '../../../src/auth/index.ts';
import { keepsPasskeys } from '../../../src/auth/runtime/passkeys.ts';
import { TEAM_API } from '../../api/.generated/team/index.ts';

/** From the environment, because a trace also holds the source of the tests. */
const PASSWORD = process.env['LOGIN_SECRETS_PASSWORD'] ?? '';
/** What the site keeps in `sessionStorage` once signed in. */
const SESSION = process.env['LOGIN_SECRETS_SESSION'] ?? '';
const MEMBER = {
    uuid: '5f0c1a52-7c0b-4a53-9a0e-0d6f3f1f6a01',
    name: 'Ada',
    role: 'reader',
    tags: [],
};
const FORM = `<form method="post" action="/login">
    <label>User <input name="user"></label><label>Password <input name="password"></label>
    <button>Sign in</button></form>`;

/** Answers a submitted login form with the cookie of its user. */
function signIn(form: URLSearchParams, outgoing: ServerResponse): void {
    const isRight = form.get('password') === PASSWORD;
    outgoing.writeHead(303, {
        location: '/home',
        ...(isRight ? { 'set-cookie': `user=${form.get('user') ?? ''}; Path=/` } : {}),
    });
    outgoing.end();
}

/** Answers as the team API, to whoever has a cookie. A `POST` needs none. */
function answerAsApi(
    { method = '', url = '', headers }: IncomingMessage,
    outgoing: ServerResponse,
) {
    const status = new Map([
        ['POST', 201],
        ['DELETE', 204],
    ]).get(method);
    const isKnown = method === 'POST' || headers.cookie !== undefined;
    outgoing.writeHead(isKnown ? (status ?? 200) : 401, { 'content-type': 'application/json' });
    outgoing.end(method === 'DELETE' ? undefined : JSON.stringify(MEMBER));
    process.stdout.write(`${method} ${url} as ${headers.cookie ?? 'nobody'}\n`);
}

const SITE = createServer((incoming, outgoing) => {
    let sent = '';
    incoming.on('data', (chunk: Buffer) => {
        sent += chunk.toString();
    });
    incoming.on('end', () => {
        const { url = '/', method = '', headers } = incoming;
        if (url === '/login' && method === 'POST') {
            signIn(new URLSearchParams(sent), outgoing);
        } else if (url.startsWith('/members')) {
            answerAsApi(incoming, outgoing);
        } else {
            outgoing.writeHead(200, { 'content-type': 'text/html' });
            outgoing.end(url === '/login' ? FORM : `<p>${headers.cookie ?? 'nobody'}</p>`);
        }
    });
});
await new Promise<void>((resolve) => {
    SITE.listen(0, '127.0.0.1', resolve);
});
SITE.unref();
const ADDRESS = SITE.address();
const PORT = typeof ADDRESS === 'object' ? ADDRESS?.port : undefined;
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;

/** Signs in as a user of the site. */
const loginAs = (name: string) => ({
    storageState: uiLogin(
        { user: name, password: PASSWORD, session: SESSION },
        async ({ page, user, password, session }) => {
            if (keepsPasskeys()) {
                await page.context().credentials.create('localhost');
            }
            await page.goto('/login');
            await page.getByLabel('User').fill(user);
            await page.getByLabel('Password').fill(password);
            // The ways of typing that do not go through a locator, and a request of its own.
            await page.keyboard.type(password);
            await (await page.$('[name=password]'))?.fill(password);
            await page.request.post('/check', { data: password });
            await page.getByRole('button', { name: 'Sign in' }).click();
            await page.waitForURL('**/home');
            await page.evaluate((value) => {
                Reflect.get(globalThis, 'sessionStorage').setItem('token', value);
            }, session);
        },
        { sessionStorage: true, passkeys: keepsPasskeys() },
    ),
});

const { test, expect } = createApiTest(
    { team: { ...TEAM_API, baseUrl: ORIGIN } },
    {
        identities: defineIdentities(
            {
                page: loginAs('page'),
                api: loginAs('api'),
                other: loginAs('other'),
                cleaner: loginAs('cleaner'),
                robot: { token: staticToken('robot-token') },
            },
            { directory: join(process.env['LOGIN_SECRETS_OUTPUT'] ?? '.', 'auth') },
        ),
        cleanUp: { identity: 'cleaner' },
    },
);
test.use({ baseURL: ORIGIN });

test.describe('ui', () => {
    test.use({ identity: { ui: 'page' } });
    test('the user of the page', async ({ page }) => {
        await page.goto('/home');
        await expect(page.getByText('user=page')).toBeVisible();
        expect(await page.evaluate(`sessionStorage.getItem('token') !== null`)).toBe(true);
    });
});

test.describe('api', () => {
    test.use({ identity: { api: 'api' } });
    test('the user of the API', async ({ api }) => {
        await api.team.endpoint('/members/{uuid}').get.raw(MEMBER.uuid);
    });
});

test.describe('apiAs and clean-up', () => {
    test.use({ identity: { api: 'robot' } });
    test('another user of the API', async ({ apiAs, page }) => {
        await page.goto('/home');
        await apiAs('other').team.endpoint('/members/{uuid}').get.raw(MEMBER.uuid);
        await expect(page.getByText('nobody')).toBeVisible();
    });
    test('the user who cleans up', async ({ api }) => {
        await api.team.endpoint('/members').post.raw({ name: 'Ada', role: 'reader' });
    });
});
