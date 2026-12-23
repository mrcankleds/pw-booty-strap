import { createServer, type IncomingHttpHeaders } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base, type Browser } from '@playwright/test';
import {
    defineIdentities,
    env,
    uiLogin,
    withIdentities,
    type IStorageStateProvider,
} from '../../src/auth/index.ts';
import { IdentityManager } from '../../src/auth/runtime/IdentityManager.ts';

/** The headers of every request to `/login`, newest last. */
const LOGINS: IncomingHttpHeaders[] = [];

/** A site where `/login?user=<name>` signs a user in, and every page shows who that is. */
const SITE = createServer((incoming, outgoing) => {
    const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
    const user = url.searchParams.get('user');
    if (url.pathname === '/login') {
        LOGINS.push(incoming.headers);
    }
    outgoing.writeHead(200, {
        'content-type': 'text/html',
        ...(user === null ? {} : { 'set-cookie': `user=${user}; Path=/; Max-Age=3600` }),
    });
    outgoing.end(`<p id="who">${incoming.headers.cookie ?? 'anonymous'}</p>`);
});
await new Promise<void>((resolve) => {
    SITE.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SITE.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${String(ADDRESS.port)}`;
const DIRECTORY = join(await mkdtemp(join(tmpdir(), 'pb-login-state-')), 'auth');

const IDENTITIES = defineIdentities(
    {
        visitor: {
            storageState: uiLogin(async ({ page }) => {
                await page.goto('/login?user=visitor');
                // Text rather than a function, because these files are checked without DOM types.
                await page.evaluate(`localStorage.setItem('seen', JSON.stringify({
                    language: navigator.language,
                    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    width: innerWidth,
                }))`);
            }),
        },
        regular: {
            storageState: uiLogin(async ({ page }) => {
                await page.goto('/login?user=regular');
            }),
        },
        guest: {},
    },
    { directory: DIRECTORY, defaultUiIdentity: 'regular' },
);

const test = withIdentities(base, IDENTITIES);

test.use({ baseURL: ORIGIN });

test.afterAll(() => {
    SITE.close();
});

/** Signs in with a provider under the name `web`, and returns the user that a test would be. */
async function userAfter(browser: Browser, storageState: IStorageStateProvider): Promise<string> {
    // A new manager each time, as in a new run: only the directory is shared.
    const manager = new IdentityManager(
        defineIdentities({ web: { storageState } }, { directory: DIRECTORY }),
    );
    const file = await manager.storageStateFor('web', async () => Promise.resolve(browser), ORIGIN);
    const context = await browser.newContext({ storageState: file ?? 'missing', baseURL: ORIGIN });
    try {
        const page = await context.newPage();
        await page.goto('/home');
        return await page.locator('#who').innerText();
    } finally {
        await context.close();
    }
}

test.describe('the saved login belongs to the login that made it', () => {
    test('changing the login function signs in again', async ({ browser }) => {
        const alice = uiLogin(async ({ page }) => {
            await page.goto('/login?user=alice');
        });
        const bob = uiLogin(async ({ page }) => {
            await page.goto('/login?user=bob');
        });
        expect(await userAfter(browser, alice)).toBe('user=alice');
        expect(await userAfter(browser, bob)).toBe('user=bob');
        const before = LOGINS.length;
        expect(await userAfter(browser, alice)).toBe('user=alice');
        expect(LOGINS).toHaveLength(before);
    });

    test('changing the value of an input signs in again', async ({ browser }) => {
        const providerNow = (): IStorageStateProvider =>
            uiLogin({ user: env('LOGIN_STATE_USER') }, async ({ page, user }) => {
                await page.goto(`/login?user=${user}`);
            });
        process.env['LOGIN_STATE_USER'] = 'carol';
        expect(await userAfter(browser, providerNow())).toBe('user=carol');
        process.env['LOGIN_STATE_USER'] = 'dave';
        expect(await userAfter(browser, providerNow())).toBe('user=dave');
    });
});

test.describe('the login uses the settings of the project', () => {
    test.use({
        identity: { ui: 'visitor' },
        extraHTTPHeaders: { 'x-tenant': 'north' },
        userAgent: 'login-state-agent',
        locale: 'fr-FR',
        timezoneId: 'Asia/Tokyo',
        viewport: { width: 611, height: 700 },
    });

    test('headers, user agent, locale, time zone and viewport', async ({ page }) => {
        await page.goto('/home');
        await expect(page.locator('#who')).toHaveText('user=visitor');
        expect(LOGINS.at(-1)).toMatchObject({
            'x-tenant': 'north',
            'user-agent': 'login-state-agent',
        });
        const seen: unknown = await page.evaluate(`JSON.parse(localStorage.getItem('seen'))`);
        expect(seen).toEqual({ language: 'fr-FR', zone: 'Asia/Tokyo', width: 611 });
    });
});

test.describe('a default browser user', () => {
    test('is signed in when the test chooses nobody', async ({ page }) => {
        await page.goto('/home');
        await expect(page.locator('#who')).toHaveText('user=regular');
    });

    test.describe('and a guest', () => {
        test.use({ identity: { ui: 'guest' } });

        test('starts signed out', async ({ page }) => {
            await page.goto('/home');
            await expect(page.locator('#who')).toHaveText('anonymous');
        });
    });
});

test('a login inside a test never starts as the identity of that test', async ({ browser }) => {
    const provider = uiLogin(async ({ page }) => {
        await page.goto('/home');
        const who = await page.locator('#who').innerText();
        await page.goto(`/login?user=after-${who}`);
    });
    expect(await userAfter(browser, provider)).toBe('user=after-anonymous');
});
