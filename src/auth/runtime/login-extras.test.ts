import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { temporaryFolder } from '../../lib/testing/temporary-folder.ts';
import { defineIdentities } from '../define.ts';
import { uiLogin, type IUiLoginOptions } from '../providers/storage-state.ts';
import { totp } from '../providers/totp.ts';
import { fakeBrowser } from '../testing/fake-browser.ts';
import { IdentityManager } from './IdentityManager.ts';
import { installPasskeys, keepsPasskeys } from './passkeys.ts';

const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const SITE = 'https://shop.example.test';

/** Signs in with the options, in a browser context that has the given members. */
async function signIn(options: IUiLoginOptions, context: object) {
    const warnings: string[] = [];
    const directory = join(await temporaryFolder('pb-extras-'), 'auth');
    const web = { storageState: uiLogin(async () => Promise.resolve(), options) };
    const log = { debug: () => undefined, warn: (text: string) => warnings.push(text) };
    const manager = new IdentityManager(defineIdentities({ web }, { directory }), { log });
    const file = manager.storageStateFor('web', fakeBrowser({ context }), undefined);
    return { file, warnings };
}

/** A page whose script gives this answer. */
const pageWith = (answer: unknown) => ({ evaluate: async () => Promise.resolve(answer) });

describe('sessionStorage', () => {
    test('is saved for the origins that have values', async () => {
        const saved = [{ name: 'theme', value: 'dark' }];
        const { file, warnings } = await signIn(
            { sessionStorage: true },
            {
                pages: () => [
                    pageWith({ origin: SITE, values: '{"token":"ada"}' }),
                    pageWith({ origin: 'https://other.example.test', values: '{"a":"b"}' }),
                    pageWith({ origin: 'https://empty.example.test', values: '{}' }),
                    pageWith(undefined),
                ],
                storageState: async () =>
                    Promise.resolve({
                        cookies: [],
                        origins: [{ origin: SITE, localStorage: saved }],
                    }),
            },
        );
        const name = 'pw-booty-strap:session';
        expect(JSON.parse(await readFile((await file) ?? '', 'utf8'))).toEqual({
            cookies: [],
            origins: [
                { origin: SITE, localStorage: [...saved, { name, value: '{"token":"ada"}' }] },
                {
                    origin: 'https://other.example.test',
                    localStorage: [{ name, value: '{"a":"b"}' }],
                },
            ],
        });
        expect(warnings).toEqual([]);
    });

    test('warns when the login left nothing there', async () => {
        const { file, warnings } = await signIn({ sessionStorage: true }, { pages: () => [] });
        await file;
        expect(warnings.join()).toContain('left nothing in sessionStorage');
    });
});

describe('passkeys', () => {
    test('need a Playwright that keeps them out of traces', async () => {
        expect(
            ['1.57.0', '1.64.2', '1.65.0', '2.0.0'].map((version) => keepsPasskeys(version)),
        ).toEqual([false, false, true, true]);
        const context = await (await fakeBrowser()()).newContext({});
        expect(await rejectionOf(installPasskeys(context, '1.64.2'))).toContain('1.65 or later');
    });

    test('are saved with the login', async () => {
        const events: string[] = [];
        const { file } = await signIn(
            { passkeys: true },
            {
                credentials: {
                    install: async () => {
                        events.push('install');
                        return Promise.resolve();
                    },
                },
                storageState: async (options: object) => {
                    events.push(JSON.stringify(options));
                    return Promise.resolve({ cookies: [], origins: [] });
                },
            },
        );
        await file;
        expect(events).toEqual(['install', '{"indexedDB":true,"credentials":true}']);
    });
});

test('a code that a login typed is in no error', async () => {
    const directory = join(await temporaryFolder('pb-extras-'), 'auth');
    let typed = 'none';
    const web = {
        storageState: uiLogin({ code: totp(SECRET) }, async ({ code }) => {
            typed = await code();
            throw new Error(`locator.click: Timeout 5ms exceeded.\nwaiting for text=${typed}`);
        }),
    };
    const manager = new IdentityManager(defineIdentities({ web }, { directory }));
    const message = await rejectionOf(manager.storageStateFor('web', fakeBrowser(), undefined));
    expect(typed).toMatch(/^\d{6}$/u);
    expect(message).toContain('[hidden]');
    expect(message).not.toContain(typed);
});
