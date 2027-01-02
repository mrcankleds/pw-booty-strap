import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import { defineIdentities, totp, uiLogin, withIdentities } from '../../src/auth/index.ts';
import { keepsPasskeys } from '../../src/auth/runtime/passkeys.ts';
import { temporaryFolder } from '../../src/lib/testing/temporary-folder.ts';

const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

/** Shows who `sessionStorage` says is signed in, as a site with Microsoft's MSAL does. */
const HOME = `<p id="who"></p><button id="out">Sign out</button><script>
    const show = () => { who.textContent = sessionStorage.getItem('token') ?? 'nobody'; };
    out.onclick = () => { sessionStorage.clear(); show(); };
    show();
</script>`;

const CODE_FORM = `<label>Code <input name="code"></label><button>Sign in</button><script>
    document.querySelector('button').onclick = async () => {
        const answer = await fetch('/check?code=' + document.querySelector('input').value);
        if (answer.ok) {
            sessionStorage.setItem('token', await answer.text());
            location.href = '/home';
        }
    };
</script>`;

/** Makes a passkey, or signs in with the one there is. */
const PASSKEY = `<button id="make">Create a passkey</button><button id="use">Sign in</button><p id="who">nobody</p><script>
    const challenge = new Uint8Array(32);
    make.onclick = async () => {
        await navigator.credentials.create({ publicKey: {
            challenge, rp: { id: 'localhost', name: 'Shop' },
            user: { id: new Uint8Array([1]), name: 'ada', displayName: 'Ada' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        } });
        who.textContent = 'made';
    };
    use.onclick = async () => {
        const found = await navigator.credentials.get({ publicKey: { challenge, rpId: 'localhost' } });
        who.textContent = 'signed in with ' + found.type;
    };
</script>`;

let logins = 0;
/** The code when the form was opened. The next one can start before the form is sent. */
let codeAtOpening = '';
const SITE = createServer((incoming, outgoing) => {
    const url = new URL(incoming.url ?? '/', 'http://localhost');
    const pages = new Map([
        ['/login', CODE_FORM],
        ['/home', HOME],
        ['/passkey', PASSKEY],
    ]);
    void totp(SECRET)().then((code) => {
        if (url.pathname !== '/check') {
            codeAtOpening = url.pathname === '/login' ? code : codeAtOpening;
            outgoing.writeHead(200, { 'content-type': 'text/html' });
            outgoing.end(pages.get(url.pathname) ?? '');
            return;
        }
        const isRight = [codeAtOpening, code].includes(url.searchParams.get('code') ?? 'missing');
        logins += 1;
        outgoing.writeHead(isRight ? 200 : 401);
        outgoing.end(isRight ? 'ada' : '');
    });
});
await new Promise<void>((resolve) => {
    SITE.listen(0, 'localhost', resolve);
});
const ADDRESS = SITE.address();
const PORT = typeof ADDRESS === 'object' ? ADDRESS?.port : undefined;
const DIRECTORY = join(await temporaryFolder('pb-second-step-'), 'auth');

const test = withIdentities(
    base,
    defineIdentities(
        {
            coder: {
                storageState: uiLogin(
                    { code: totp(SECRET) },
                    async ({ page, code }) => {
                        await page.goto('/login');
                        await page.getByLabel('Code').fill(await code());
                        await page.getByRole('button', { name: 'Sign in' }).click();
                        await page.waitForURL('**/home');
                    },
                    { sessionStorage: true },
                ),
            },
            keyHolder: {
                storageState: uiLogin(
                    async ({ page }) => {
                        await page.goto('/passkey');
                        await page.getByRole('button', { name: 'Create a passkey' }).click();
                        await page.getByText('made').waitFor();
                    },
                    { passkeys: true },
                ),
            },
        },
        { directory: DIRECTORY },
    ),
);
// Passkeys need a name rather than an address of numbers.
test.use({ baseURL: `http://localhost:${String(PORT)}` });

test.afterAll(() => {
    SITE.close();
});

test.describe('a site that asks for a code and keeps its login in sessionStorage', () => {
    test.use({ identity: { ui: 'coder' } });

    test('opens signed in, in every tab', async ({ page, context }) => {
        await page.goto('/home');
        await expect(page.locator('#who')).toHaveText('ada');
        const second = await context.newPage();
        await second.goto('/home');
        await expect(second.locator('#who')).toHaveText('ada');
    });

    test('stays signed out after signing out', async ({ page }) => {
        await page.goto('/home');
        await page.getByRole('button', { name: 'Sign out' }).click();
        await expect(page.locator('#who')).toHaveText('nobody');
        await page.reload();
        await expect(page.locator('#who')).toHaveText('nobody');
    });

    test('has signed in once for all of these, and saved no secret', async ({ page }) => {
        await page.goto('/home');
        await expect(page.locator('#who')).toHaveText('ada');
        expect(logins).toBe(1);
        const folder = join(DIRECTORY, 'state');
        const files = await readdir(folder);
        const saved = files.find((name) => /^coder.*\.json$/u.test(name)) ?? 'missing';
        expect(await readFile(join(folder, saved), 'utf8')).not.toContain(SECRET);
    });
});

test.describe('a site with passkeys', () => {
    test.use({ identity: { ui: 'keyHolder' } });

    for (const visit of keepsPasskeys() ? ['first', 'second'] : []) {
        test(`signs in with the saved passkey on the ${visit} visit`, async ({ page }) => {
            await page.goto('/passkey');
            await page.getByRole('button', { name: 'Sign in' }).click();
            await expect(page.locator('#who')).toHaveText('signed in with public-key');
        });
    }
});
