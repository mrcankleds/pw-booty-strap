import { describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { defineIdentities } from '../define.ts';
import { fakeBrowser } from '../testing/fake-browser.ts';
import { IdentityManager } from './IdentityManager.ts';
import { expectedMode } from '../../lib/testing/expected-mode.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { uiLogin } from '../providers/storage-state.ts';
import type {
    IIdentityHandle,
    IStorageStateLoginOptions,
    IStorageStateProvider,
    IToken,
    ITokenProvider,
} from '../types.ts';

/** A provider that counts calls and issues `t1`, `t2`, … */
function counting(
    options: {
        readonly lifetime?: number;
        readonly refreshable?: boolean;
        readonly persist?: boolean;
        readonly clock?: () => number;
    } = {},
): { provider: ITokenProvider; calls: { acquire: number; refresh: number } } {
    const calls = { acquire: 0, refresh: 0 };
    const issue = (name: string): IToken => ({
        accessToken: name,
        tokenType: 'Bearer',
        ...(options.lifetime === undefined
            ? {}
            : { expiresAt: (options.clock ?? Date.now)() + options.lifetime }),
    });
    const provider: ITokenProvider = {
        kind: 'counting',
        fingerprint: [options.lifetime, options.refreshable],
        persist: options.persist ?? false,
        async acquire() {
            await Promise.resolve();
            calls.acquire += 1;
            return issue(`a${String(calls.acquire)}`);
        },
        ...(options.refreshable === true
            ? {
                  refresh: async () => {
                      calls.refresh += 1;
                      return Promise.resolve(issue(`r${String(calls.refresh)}`));
                  },
              }
            : {}),
    };
    return { provider, calls };
}

/** A manager over identities in a fresh directory. */
async function managerFor(
    identities: Parameters<typeof defineIdentities>[0],
    refreshBefore = 1000,
    clock?: () => number,
): Promise<{ manager: IdentityManager; directory: string; warnings: string[] }> {
    const warnings: string[] = [];
    const warn = (message: string): void => {
        warnings.push(message);
    };
    const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
    const manager = new IdentityManager(
        defineIdentities(identities, { directory: join(directory, 'auth'), refreshBefore }),
        { log: { debug: () => undefined, warn }, ...(clock ? { clock } : {}) },
    );
    return { manager, directory, warnings };
}

describe('IdentityManager tokens', () => {
    test('caches a token, and shares one call between concurrent requests', async () => {
        const { provider, calls } = counting();
        const { manager } = await managerFor({ admin: { token: provider } });
        const handle = manager.handle('admin');
        const tokens = await Promise.all([handle.token(), handle.token(), handle.token()]);
        expect(tokens).toEqual(['a1', 'a1', 'a1']);
        expect(await handle.token()).toBe('a1');
        expect(calls.acquire).toBe(1);
        expect(handle.name).toBe('admin');
    });

    test('renews inside the refreshBefore window: refresh when possible, else acquire', async () => {
        let now = 1_000_000;
        const clock = (): number => now;
        const refreshable = counting({ lifetime: 500, refreshable: true, clock });
        const plain = counting({ lifetime: 500, clock });
        const { manager } = await managerFor(
            { a: { token: refreshable.provider }, b: { token: plain.provider } },
            1000,
            clock,
        );
        expect(await manager.handle('a').token()).toBe('a1');
        // refreshBefore (1000) exceeds the lifetime, so the margin is half of it: no renewal yet.
        expect(await manager.handle('a').token()).toBe('a1');
        now += 300;
        expect(await manager.handle('a').token()).toBe('r1');
        expect(refreshable.calls).toEqual({ acquire: 1, refresh: 1 });
        await manager.handle('b').token();
        now += 300;
        expect(await manager.handle('b').token()).toBe('a2');
        expect(plain.calls.acquire).toBe(2);
    });

    test('compare-and-refresh: concurrent refusals of one token renew it once', async () => {
        const { provider, calls } = counting({ lifetime: 3_600_000 });
        const { manager } = await managerFor({ admin: { token: provider } });
        const handle = manager.handle('admin');
        expect(await handle.token()).toBe('a1');
        const renewed = await Promise.all([
            handle.token(undefined, { rejected: 'a1' }),
            handle.token(undefined, { rejected: 'a1' }),
            handle.header(undefined, { rejected: 'Bearer a1' }),
        ]);
        expect(renewed).toEqual(['a2', 'a2', 'Bearer a2']);
        expect(calls.acquire).toBe(2);
        // A refusal of a token that has since been replaced returns the newer one.
        expect(await handle.token(undefined, { rejected: 'a1' })).toBe('a2');
        expect(await handle.header(undefined, { rejected: 'Bearer a1' })).toBe('Bearer a2');
        expect(calls.acquire).toBe(2);
    });

    test('compare-and-refresh across managers sharing a directory renews once', async () => {
        const { provider, calls } = counting({ lifetime: 3_600_000, persist: true });
        const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
        const make = () =>
            new IdentityManager(
                defineIdentities(
                    { admin: { token: provider } },
                    { directory: join(directory, 'auth'), refreshBefore: 1000 },
                ),
                { log: { debug: () => undefined, warn: () => undefined } },
            );
        const [first, second] = [make().handle('admin'), make().handle('admin')];
        expect(await first.token()).toBe('a1');
        expect(await second.token()).toBe('a1');
        expect(await first.token(undefined, { rejected: 'a1' })).toBe('a2');
        // The second manager still holds `a1` in memory, but finds `a2` on disk.
        expect(await second.token(undefined, { rejected: 'a1' })).toBe('a2');
        expect(calls.acquire).toBe(2);
    });

    test('invalidate discards the token; persisted tokens are written under the directory', async () => {
        const { provider, calls } = counting({ lifetime: 3_600_000, persist: true });
        const { manager, directory } = await managerFor({ admin: { token: provider } });
        const handle = manager.handle('admin');
        await handle.token();
        const written = await readFile(join(directory, 'auth', '.gitignore'), 'utf8');
        expect(written).toBe('*\n');
        await handle.invalidate();
        expect(await handle.token()).toBe('a2');
        expect(calls.acquire).toBe(2);
    });

    test('names credentials, and builds header values', async () => {
        const basic: ITokenProvider = {
            ...counting().provider,
            acquire: async () => Promise.resolve({ accessToken: 'ada:pw', tokenType: 'Basic' }),
        };
        const { provider } = counting();
        const { manager } = await managerFor({
            robot: { credentials: { legacy: basic, default: provider } },
        });
        const handle: IIdentityHandle = manager.handle('robot');
        expect(await handle.header('legacy')).toBe(`Basic ${btoa('ada:pw')}`);
        expect(await handle.header()).toBe('Bearer a1');
    });

    test('a failure names the identity and keeps the original error', async () => {
        const refused = new Error('refused');
        const { provider } = counting();
        const failing = { ...provider, acquire: async () => Promise.reject(refused) };
        const { manager } = await managerFor({
            admin: { token: failing, credentials: { reports: failing } },
        });
        const handle: IIdentityHandle = manager.handle('admin');
        const error: unknown = await handle.token().catch((reason: unknown) => reason);
        expect(error).toMatchObject({
            message: 'The token of the identity "admin" is not available: refused',
            cause: refused,
        });
        expect(await rejectionOf(handle.header('reports'))).toBe(
            'The credential "reports" of the identity "admin" is not available: refused',
        );
    });

    test('unknown identities and credentials are explained', async () => {
        const { provider } = counting();
        const { manager } = await managerFor({ admin: { token: provider } });
        expect(() => manager.handle('root' as 'admin')).toThrow('Declared identities: admin.');
        const admin: IIdentityHandle = manager.handle('admin');
        expect(await rejectionOf(admin.token('nope'))).toContain('has no credential "nope"');
        const empty = await managerFor({});
        expect(() => empty.manager.handle('x' as never)).toThrow('Declared identities: none.');
    });
});

describe('IdentityManager storage state', () => {
    test('has none for an identity without a provider', async () => {
        const { provider } = counting();
        const { manager } = await managerFor({ admin: { token: provider } });
        expect(await manager.storageStateFor('admin', fakeBrowser(), undefined)).toBeUndefined();
    });

    test('refuses an unsafe name from a hand-built identity map', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
        const manager = new IdentityManager({
            identities: { '../escape': { storageState: uiLogin(async () => Promise.resolve()) } },
            options: { directory: join(directory, 'auth'), refreshBefore: 0 },
        });
        expect(
            await rejectionOf(manager.storageStateFor('../escape', fakeBrowser(), undefined)),
        ).toContain('may only contain');
    });

    test('logs in once, saves privately, then reuses the file while fresh', async () => {
        let logins = 0;
        const { manager, directory } = await managerFor({
            web: {
                storageState: uiLogin(async () => {
                    logins += 1;
                    return Promise.resolve();
                }),
            },
        });
        const events: string[] = [];
        const browser = fakeBrowser({ events });
        const [first, second] = await Promise.all([
            manager.storageStateFor('web', browser, 'http://127.0.0.1:1'),
            manager.storageStateFor('web', browser, 'http://127.0.0.1:1'),
        ]);
        expect(first).toMatch(/web\.[0-9a-f]{16}\.json$/u);
        expect(dirname(first ?? '')).toBe(join(directory, 'auth', 'state'));
        expect(second).toBe(first);
        expect(logins).toBe(1);
        expect(events).toEqual([
            'open',
            'context baseURL=http://127.0.0.1:1',
            'page',
            'save indexedDB=true',
            'close',
        ]);
        expect((await stat(first ?? '')).mode % 0o1000).toBe(expectedMode(0o600));
        await manager.storageStateFor('web', browser, 'http://127.0.0.1:1');
        expect(logins).toBe(1);
    });

    test('logs in again when the file is older than maxAge or has an expired cookie', async () => {
        let logins = 0;
        const { manager } = await managerFor({
            web: {
                storageState: uiLogin(
                    async () => {
                        logins += 1;
                        return Promise.resolve();
                    },
                    { maxAge: 60_000 },
                ),
            },
        });
        const browser = fakeBrowser();
        const file = (await manager.storageStateFor('web', browser, undefined)) ?? '';
        const old = new Date(Date.now() - 120_000);
        await utimes(file, old, old);
        await manager.storageStateFor('web', browser, undefined);
        expect(logins).toBe(2);
        await writeFile(
            file,
            JSON.stringify({
                cookies: [{ name: 'a', expires: 1, httpOnly: true }, 'x'],
                origins: [],
            }),
        );
        await manager.storageStateFor('web', browser, undefined);
        expect(logins).toBe(3);
        await writeFile(file, 'not json');
        await manager.storageStateFor('web', browser, undefined);
        expect(logins).toBe(4);
        // Lasts as long as the browser, or belongs to a script such as analytics.
        const others = [
            { name: 'a', expires: -1, httpOnly: true },
            { name: '_gat', expires: 1 },
        ];
        await writeFile(file, JSON.stringify({ cookies: others }));
        await manager.storageStateFor('web', browser, undefined);
        expect(logins).toBe(4);
    });

    test('only the named session cookie decides, when there is a name', async () => {
        let logins = 0;
        const login = async (): Promise<void> => {
            logins += 1;
            return Promise.resolve();
        };
        const { manager } = await managerFor({
            web: { storageState: uiLogin(login, { sessionCookie: 'sid' }) },
        });
        const file = (await manager.storageStateFor('web', fakeBrowser(), undefined)) ?? '';
        const save = async (name: string): Promise<void> =>
            writeFile(file, JSON.stringify({ cookies: [{ name, expires: 1, httpOnly: true }] }));
        await save('__cf_bm');
        await manager.storageStateFor('web', fakeBrowser(), undefined);
        expect(logins).toBe(1);
        await save('sid');
        await manager.storageStateFor('web', fakeBrowser(), undefined);
        expect(logins).toBe(2);
    });

    test('warns when the login does not set the named session cookie', async () => {
        const login = async (): Promise<void> => Promise.resolve();
        const { manager, warnings } = await managerFor({
            named: { storageState: uiLogin(login, { sessionCookie: 'sesion' }) },
            unnamed: { storageState: uiLogin(login) },
        });
        const cookies = [{ name: 'sesion', expires: -1 }];
        const right = fakeBrowser({
            context: { storageState: async () => Promise.resolve({ cookies, origins: [] }) },
        });
        await manager.storageStateFor('named', right, 'http://127.0.0.1:1');
        await manager.storageStateFor('unnamed', fakeBrowser(), undefined);
        expect(warnings).toEqual([]);
        await manager.storageStateFor('named', fakeBrowser(), undefined);
        expect(warnings.join('\n')).toContain('"named" set no cookie called "sesion"');
    });

    test('a login that keeps failing is not tried again, until its inputs change', async () => {
        const directory = join(await mkdtemp(join(tmpdir(), 'pb-identity-')), 'auth');
        const tried: string[] = [];
        /** Signs in as a worker of its own would, and gives the error. */
        const attempt = async (password: string): Promise<string> => {
            const storageState = uiLogin({ password }, async ({ password: typed }) => {
                tried.push(typed);
                return Promise.reject(new Error('locator.waitFor: wrong password'));
            });
            const manager = new IdentityManager(
                defineIdentities({ web: { storageState } }, { directory }),
            );
            return rejectionOf(manager.storageStateFor('web', fakeBrowser(), undefined));
        };
        for (let count = 0; count < 3; count += 1) {
            expect(await attempt('old')).not.toContain('not tried again');
        }
        const refused = await attempt('old');
        expect(refused).toContain('wrong password');
        expect(refused).toContain('It has failed 3 times in this run, so it was not tried again');
        await attempt('new');
        expect(tried).toEqual(['old', 'old', 'old', 'new']);
    });

    test('a failed login keeps no state and releases the lock', async () => {
        let attempt = 0;
        const { manager } = await managerFor({
            web: {
                storageState: uiLogin(async () => {
                    attempt += 1;
                    return attempt === 1
                        ? Promise.reject(new Error('page.goto: bad login'))
                        : Promise.resolve();
                }),
            },
        });
        const events: string[] = [];
        const browser = fakeBrowser({ events });
        const message = await rejectionOf(manager.storageStateFor('web', browser, undefined));
        expect(message).toContain('The login of the identity "web" failed: page.goto: bad login');
        expect(events.at(-1)).toBe('close');
        expect(await manager.storageStateFor('web', browser, undefined)).toMatch(
            /web\.[0-9a-f]{16}\.json$/u,
        );
    });

    test('an error while closing the browser context never hides the error of the login', async () => {
        const { manager } = await managerFor({
            web: {
                storageState: uiLogin(async () =>
                    Promise.reject(new Error('page.goto: bad login')),
                ),
            },
        });
        const browser = fakeBrowser({
            context: { close: async () => Promise.reject(new Error('has been closed')) },
        });
        const message = await rejectionOf(manager.storageStateFor('web', browser, undefined));
        expect(message).toContain('bad login');
        expect(message).not.toContain('has been closed');
    });

    test('a login that never ends is stopped within the time given, and so are its actions', async () => {
        const { manager } = await managerFor({
            web: {
                storageState: uiLogin(async () => Promise.withResolvers<undefined>().promise),
            },
        });
        const actions: number[] = [];
        const navigations: number[] = [];
        const context = {
            setDefaultTimeout: (milliseconds: number) => actions.push(milliseconds),
            setDefaultNavigationTimeout: (milliseconds: number) => navigations.push(milliseconds),
        };
        const browser = fakeBrowser({ context });
        const started = Date.now();
        const message = await rejectionOf(
            manager.storageStateFor('web', browser, undefined, {
                timeout: 1000,
                navigationTimeout: 50,
            }),
        );
        expect(message).toContain('The login of the identity "web" did not finish within 900 ms');
        expect(Date.now() - started).toBeLessThan(1000);
        // The time that an action may take shrinks with the time left, and never reaches 0: none.
        expect(actions.length).toBeGreaterThan(2);
        expect(actions.at(0)).toBeLessThanOrEqual(650);
        expect(actions.at(-1)).toBeLessThan(actions.at(0) ?? 0);
        expect(Math.min(...actions)).toBeGreaterThan(0);
        // A shorter timeout of the project's own is kept.
        expect(navigations.at(0)).toBe(50);
    });
});

describe('what a saved storage state belongs to', () => {
    /** Signs in with a provider in a shared directory and returns the file. */
    async function fileOf(
        directory: string,
        storageState: IStorageStateProvider,
        contextOptions: NonNullable<IStorageStateLoginOptions['contextOptions']> = {},
    ): Promise<string> {
        const manager = new IdentityManager(
            defineIdentities({ web: { storageState } }, { directory: join(directory, 'auth') }),
        );
        return (
            (await manager.storageStateFor('web', fakeBrowser(), undefined, { contextOptions })) ??
            ''
        );
    }

    /** A login that never changes. */
    const login = async (): Promise<void> => Promise.resolve();

    test('its login, maxAge and inputs', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
        const files = await Promise.all([
            fileOf(directory, uiLogin(login)),
            fileOf(
                directory,
                uiLogin(async () => {
                    await Promise.resolve('somebody else');
                }),
            ),
            fileOf(directory, uiLogin(login, { maxAge: 5000 })),
            fileOf(directory, uiLogin({ user: 'alice@example.test' }, login)),
            fileOf(directory, uiLogin({ user: () => 'bob@example.test' }, login)),
        ]);
        expect(new Set(files).size).toBe(files.length);
        expect(files.join()).not.toMatch(/alice|bob/u);
        // A literal and a getter of the same value are the same user.
        const again = uiLogin({ user: () => 'alice@example.test' }, login);
        expect(await fileOf(directory, again)).toBe(files[3]);
    });

    test('the settings that can change who is logged in, and no others', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
        const provider = uiLogin(login);
        const plain = await fileOf(directory, provider);
        const other = await Promise.all([
            fileOf(directory, provider, { httpCredentials: { username: 'a', password: 'PW' } }),
            fileOf(directory, provider, { extraHTTPHeaders: { 'x-tenant': 'north' } }),
            fileOf(directory, provider, { locale: 'fr-FR' }),
        ]);
        expect(new Set([plain, ...other]).size).toBe(4);
        const same = await fileOf(directory, provider, {
            userAgent: 'phone',
            viewport: { width: 400, height: 700 },
            proxy: { server: 'http://127.0.0.1:1' },
        });
        expect(same).toBe(plain);
    });

    test('a provider written by hand works without inputs', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
        const file = await fileOf(directory, { maxAge: 60_000, login });
        expect(file).toMatch(/web\.[0-9a-f]{16}\.json$/u);
    });

    test('an input without a value is an error that names the identity', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-identity-'));
        const provider = uiLogin({ user: () => undefined }, login);
        expect(await rejectionOf(fileOf(directory, provider))).toContain(
            '"user" for the login of the identity "web"',
        );
    });
});
