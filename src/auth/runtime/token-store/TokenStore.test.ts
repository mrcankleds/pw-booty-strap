import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TokenStore } from './TokenStore.ts';
import type { ITokenStoreOptions } from './types.ts';
import type { IToken, ITokenProvider } from '../../types.ts';
import { expectedMode } from '../../../lib/testing/expected-mode.ts';
import { rejectionOf } from '../../../lib/testing/rejection-of.ts';
import { FakeOAuthServer } from '../../testing/FakeOAuthServer.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';

let directory: string;
let now: number;
const WARNINGS: string[] = [];

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'pb token store-'));
    now = 1_000_000;
    WARNINGS.length = 0;
});
afterEach(async () => {
    await removeFolder(directory);
});

/** A provider that counts calls and issues tokens that live for 100 seconds. */
class CountingProvider implements ITokenProvider {
    public readonly kind = 'counting';
    public readonly persist: boolean;
    public readonly refresh?: NonNullable<ITokenProvider['refresh']>;
    public acquired = 0;
    public refreshed: IToken[] = [];
    public fingerprint: readonly unknown[] = ['fixed'];
    public failNext = false;

    public constructor(persist = true, withRefresh = false) {
        this.persist = persist;
        if (withRefresh) {
            this.refresh = async (token): Promise<IToken> => {
                this.refreshed.push(token);
                return Promise.resolve(this.issue('refreshed'));
            };
        }
    }

    public async acquire(): Promise<IToken> {
        this.acquired += 1;
        if (this.failNext) {
            return Promise.reject(new Error('boom'));
        }
        return new Promise((resolve) => {
            setTimeout(() => {
                resolve(this.issue('acquired'));
            }, 20);
        });
    }

    private issue(accessToken: string): IToken {
        return { accessToken, tokenType: 'Bearer', expiresAt: now + 100_000 };
    }
}

/** Creates a store with the injected clock. */
function makeStore(overrides: Partial<ITokenStoreOptions> = {}): TokenStore {
    return new TokenStore({
        directory,
        refreshBefore: 10_000,
        clock: () => now,
        log: { debug: () => undefined, warn: (message) => WARNINGS.push(message) },
        ...overrides,
    });
}

/** Lists the token files, without lock files. */
async function tokenFiles(): Promise<string[]> {
    return (await readdir(join(directory, 'tokens'))).sort();
}

describe('freshness', () => {
    test('caches while fresh, shares across stores, then renews when stale', async () => {
        const provider = new CountingProvider();
        const first = await makeStore().get('admin', 'default', provider);
        await makeStore().get('admin', 'default', provider);
        await makeStore().get('admin', 'default', provider);
        expect(first.accessToken).toBe('acquired');
        expect(provider.acquired).toBe(1);
        now += 89_999;
        await makeStore().get('admin', 'default', provider);
        expect(provider.acquired).toBe(1);
        now += 2;
        await makeStore().get('admin', 'default', provider);
        expect(provider.acquired).toBe(2);
    });

    test('refreshes a stale token when the provider can', async () => {
        const provider = new CountingProvider(true, true);
        const store = makeStore();
        await store.get('admin', 'default', provider);
        now += 95_000;
        const token = await store.get('admin', 'default', provider);
        expect(token.accessToken).toBe('refreshed');
        expect(provider.refreshed).toHaveLength(1);
        expect(provider.acquired).toBe(1);
    });

    test('a token without expiry never goes stale', async () => {
        const provider = new CountingProvider();
        provider.acquire = async (): Promise<IToken> => {
            provider.acquired += 1;
            return Promise.resolve({ accessToken: 'forever', tokenType: 'Bearer' });
        };
        const store = makeStore();
        await store.get('a', 'default', provider);
        now += 1e12;
        await store.get('a', 'default', provider);
        expect(provider.acquired).toBe(1);
    });
});

describe('persistence', () => {
    test('non-persisted providers are memory only', async () => {
        const provider = new CountingProvider(false);
        const store = makeStore();
        await store.get('a', 'default', provider);
        await store.get('a', 'default', provider);
        expect(provider.acquired).toBe(1);
        expect(await rejectionOf(stat(join(directory, 'tokens')))).toContain('ENOENT');
        await makeStore().get('a', 'default', provider);
        expect(provider.acquired).toBe(2);
    });

    test('uses private permissions and atomic writes', async () => {
        const provider = new CountingProvider();
        await makeStore().get('admin', 'api', provider);
        expect((await stat(join(directory, 'tokens'))).mode & 0o777).toBe(expectedMode(0o700));
        expect((await stat(directory)).mode & 0o777).toBe(expectedMode(0o700));
        const files = await tokenFiles();
        expect(files).toHaveLength(1);
        const [file = ''] = files;
        expect(file).toMatch(/^admin\.api\.[0-9a-f]{16}\.json$/u);
        expect((await stat(join(directory, 'tokens', file))).mode & 0o777).toBe(
            expectedMode(0o600),
        );
        const saved = JSON.parse(await readFile(join(directory, 'tokens', file), 'utf8')) as Record<
            string,
            unknown
        >;
        expect(saved['version']).toBe(1);
        expect(saved['savedAt']).toBe(now);
    });

    test('writes a .gitignore with * when none exists', async () => {
        await makeStore().get('a', 'default', new CountingProvider());
        expect(await readFile(join(directory, '.gitignore'), 'utf8')).toBe('*\n');
    });

    test('ignores corrupt and unknown-version files and replaces them', async () => {
        const provider = new CountingProvider();
        const store = makeStore();
        await store.get('a', 'default', provider);
        const [file = ''] = await tokenFiles();
        const path = join(directory, 'tokens', file);
        for (const content of [
            '{not json',
            '{"version":2,"token":{"accessToken":"x","tokenType":"B"}}',
            '{"version":1,"token":{"accessToken":5}}',
            '[]',
        ]) {
            await writeFile(path, content);
            await makeStore().get('a', 'default', provider);
            const repaired = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
            expect(repaired['version']).toBe(1);
        }
        expect(provider.acquired).toBe(5);
    });

    test('invalidate removes the file and memory', async () => {
        const provider = new CountingProvider();
        const store = makeStore();
        await store.get('a', 'default', provider);
        await store.invalidate('a', 'default', provider);
        expect(await tokenFiles()).toEqual([]);
        await store.invalidate('a', 'default', provider);
        await store.get('a', 'default', provider);
        expect(provider.acquired).toBe(2);
        await store.invalidate('a', 'default', new CountingProvider(false));
    });
});

describe('fingerprint', () => {
    test('rotating a secret selects a new file and acquires again', async () => {
        let secret = 'one';
        const provider = new CountingProvider();
        provider.fingerprint = ['url', () => secret];
        await makeStore().get('a', 'default', provider);
        secret = 'two';
        await makeStore().get('a', 'default', provider);
        const files = await tokenFiles();
        expect(files).toHaveLength(2);
        expect(provider.acquired).toBe(2);
        for (const file of files) {
            expect(file).not.toContain('one');
        }
    });

    test('getters nested in arrays and objects count, such as a login body', async () => {
        let user = 'ada';
        const provider = new CountingProvider();
        provider.fingerprint = [[['username', () => user]], { nested: { password: () => 'pw' } }];
        await makeStore().get('a', 'default', provider);
        await makeStore().get('a', 'default', provider);
        expect(provider.acquired).toBe(1);
        user = 'grace';
        await makeStore().get('a', 'default', provider);
        expect(provider.acquired).toBe(2);
    });

    test('plain values and async getters are hashed without being stored', async () => {
        const provider = new CountingProvider();
        provider.fingerprint = ['s3cret-value', async () => Promise.resolve('also-secret')];
        await makeStore().get('a', 'default', provider);
        const [file = ''] = await tokenFiles();
        expect(file).not.toContain('secret');
        expect(await readFile(join(directory, 'tokens', file), 'utf8')).not.toContain('secret');
    });

    test('secrets are read once for all the requests of a worker', async () => {
        let reads = 0;
        const provider = new CountingProvider();
        provider.fingerprint = [
            () => {
                reads += 1;
                return 'secret';
            },
        ];
        const store = makeStore();
        await Promise.all([store.get('a', 'default', provider), store.get('a', 'x', provider)]);
        await store.get('a', 'default', provider);
        expect(reads).toBe(1);
    });

    test('a secret that could not be read is asked for again', async () => {
        let isLocked = true;
        const provider = new CountingProvider();
        provider.fingerprint = [
            () => {
                if (isLocked) {
                    throw new Error('The vault is locked.');
                }
                return 'secret';
            },
        ];
        const store = makeStore();
        expect(await rejectionOf(store.get('a', 'default', provider))).toContain('vault');
        isLocked = false;
        expect((await store.get('a', 'default', provider)).accessToken).toBe('acquired');
    });

    test('rejects unsafe identity and credential names', async () => {
        expect(
            await rejectionOf(makeStore().get('../x', 'default', new CountingProvider())),
        ).toContain('may only contain');
        expect(await rejectionOf(makeStore().get('a', 'b/c', new CountingProvider()))).toContain(
            'may only contain',
        );
    });
});

describe('concurrency', () => {
    test('a refused token is renewed once; a newer one is returned as it is', async () => {
        const provider = new CountingProvider();
        const store = makeStore();
        const first = await store.get('a', 'default', provider);
        const refused = (token: IToken): boolean => token.accessToken === first.accessToken;
        let issued = 0;
        provider.acquire = async (): Promise<IToken> => {
            issued += 1;
            return Promise.resolve({
                accessToken: `next-${String(issued)}`,
                tokenType: 'Bearer',
                expiresAt: now + 100_000,
            });
        };
        const renewed = await Promise.all([
            store.get('a', 'default', provider, { rejected: refused }),
            store.get('a', 'default', provider),
            store.get('a', 'default', provider, { rejected: refused }),
        ]);
        // The plain request joins the renewal that is already in flight.
        expect(renewed.map((token) => token.accessToken)).toEqual(['next-1', 'next-1', 'next-1']);
        expect(issued).toBe(1);
        // Another store (another process) still holding the old token reads the new one.
        const other = await makeStore().get('a', 'default', provider, { rejected: refused });
        expect(other.accessToken).toBe('next-1');
        expect(issued).toBe(1);
    });

    test('shares one request within a process', async () => {
        const provider = new CountingProvider();
        const store = makeStore();
        const tokens = await Promise.all(
            Array.from({ length: 6 }, async () => store.get('a', 'default', provider)),
        );
        expect(provider.acquired).toBe(1);
        expect(new Set(tokens.map((token) => token.accessToken)).size).toBe(1);
    });

    test('two stores in one process contact the provider once', async () => {
        const provider = new CountingProvider();
        await Promise.all([
            makeStore().get('a', 'default', provider),
            makeStore().get('a', 'default', provider),
        ]);
        expect(provider.acquired).toBe(1);
    });

    test('removes a stale lock and warns', async () => {
        const provider = new CountingProvider();
        const store = makeStore();
        await store.get('a', 'default', provider);
        await store.invalidate('a', 'default', provider);
        const key = (await tokenFilesAfter(makeStore(), provider)).replace(/\.json$/u, '');
        await rm(join(directory, 'tokens', `${key}.json`));
        const lock = join(directory, 'tokens', `${key}.json.lock`);
        await writeFile(lock, '');
        const old = new Date(now - 31_000);
        await utimes(lock, old, old);
        await makeStore({ clock: () => Date.now() + 31_000 }).get('a', 'default', provider);
        expect(WARNINGS.some((line) => line.includes('stale'))).toBe(true);
        expect((await tokenFiles()).some((file) => file.endsWith('.lock'))).toBe(false);
    });

    test('gives up waiting on a live lock', async () => {
        const provider = new CountingProvider();
        await makeStore().get('a', 'default', provider);
        const [file = ''] = await tokenFiles();
        now += 200_000;
        await writeFile(join(directory, 'tokens', `${file}.lock`), '');
        const store = makeStore({ clock: () => Date.now(), lockTimeout: 80 });
        expect(await rejectionOf(store.get('a', 'default', provider))).toContain('Timed out');
    });

    test('releases the lock when the provider fails', async () => {
        const provider = new CountingProvider();
        provider.failNext = true;
        expect(await rejectionOf(makeStore().get('a', 'default', provider))).toContain('boom');
        expect((await tokenFiles()).some((file) => file.endsWith('.lock'))).toBe(false);
        provider.failNext = false;
        expect((await makeStore().get('a', 'default', provider)).accessToken).toBe('acquired');
    });
});

/** Gets a token and returns the single resulting file name. */
async function tokenFilesAfter(store: TokenStore, provider: ITokenProvider): Promise<string> {
    await store.get('a', 'default', provider);
    const [file = ''] = await tokenFiles();
    return file;
}

describe('salt, margin and atomic writes', () => {
    test('file names use a random 32-byte salt kept in .salt (0o600), shared by stores', async () => {
        const provider = new CountingProvider();
        const file = await tokenFilesAfter(makeStore(), provider);
        expect(file).toMatch(/^a\.default\.[0-9a-f]{16}\.json$/u);
        const path = join(directory, '.salt');
        expect((await readFile(path, 'utf8')).trim()).toMatch(/^[0-9a-f]{64}$/u);
        expect((await stat(path)).mode % 0o1000).toBe(expectedMode(0o600));
        const other = await tokenFilesAfter(makeStore(), new CountingProvider());
        expect(other).toBe(file);
    });

    test('concurrent first use of a directory agrees on one salt', async () => {
        const stores = [makeStore(), makeStore(), makeStore(), makeStore()];
        await Promise.all(
            stores.map(async (store) => store.get('a', 'default', new CountingProvider())),
        );
        expect((await tokenFiles()).filter((name) => name.endsWith('.json'))).toHaveLength(1);
        expect((await readdir(directory)).sort()).toEqual(['.gitignore', '.salt', 'tokens']);
    });

    test('waits for a salt that another process is still writing', async () => {
        await writeFile(join(directory, '.gitignore'), '*\n');
        await writeFile(join(directory, '.salt'), '');
        const token = makeStore().get('a', 'default', new CountingProvider());
        setTimeout(() => void writeFile(join(directory, '.salt'), 'ab'.repeat(32)), 60);
        expect((await token).accessToken).toBe('acquired');
    });

    test('a damaged salt says what to delete', async () => {
        await writeFile(join(directory, '.gitignore'), '*\n');
        await writeFile(join(directory, '.salt'), 'nonsense');
        const message = await rejectionOf(makeStore().get('a', 'default', new CountingProvider()));
        expect(message).toContain(`Delete the folder "${directory}"`);
    });

    test('a refreshBefore longer than the lifetime does not renew a fresh token each call', async () => {
        const provider = new CountingProvider(false);
        const store = makeStore({ refreshBefore: 1_000_000 });
        await store.get('a', 'default', provider);
        await store.get('a', 'default', provider);
        expect(provider.acquired).toBe(1);
        now += 60_000;
        await store.get('a', 'default', provider);
        expect(provider.acquired).toBe(2);
    });

    test('removes the temporary file when the rename fails', async () => {
        const provider = new CountingProvider();
        const store = makeStore();
        const file = await tokenFilesAfter(store, provider);
        await rm(join(directory, 'tokens', file));
        await mkdir(join(directory, 'tokens', file));
        now += 200_000;
        await rejectionOf(makeStore().get('a', 'default', provider));
        expect((await tokenFiles()).filter((name) => name.endsWith('.tmp'))).toEqual([]);
    });
});

describe('TokenStore across processes', () => {
    // Each test starts several processes, which takes longer than the default limit on a slow
    // machine.
    const raceTimeout = 30_000;

    let server: FakeOAuthServer;
    let sharedDirectory: string;
    /** The access token that the fake server issues next. */
    let issued: string;

    beforeEach(async () => {
        issued = 'shared-token';
        server = await FakeOAuthServer.start(() => ({
            delay: 300,
            json: { access_token: issued, expires_in: 3600 },
        }));
        sharedDirectory = await mkdtemp(join(tmpdir(), 'pb race-'));
    });

    afterEach(async () => {
        await server.stop();
        await removeFolder(sharedDirectory);
    });

    /**
     * Runs four child processes that each ask the store for the same token.
     *
     * @param extra - Extra environment variables.
     * @returns Each child's exit code and printed token.
     */
    async function race(
        extra: Readonly<Record<string, string>> = {},
    ): Promise<{ readonly text: string; readonly code: number }[]> {
        const child = join(import.meta.dir, '../../testing/race-child.ts');
        const env = {
            ...process.env,
            RACE_TOKEN_URL: `${server.origin}/token`,
            RACE_DIRECTORY: sharedDirectory,
            ...extra,
        };
        const runs = Array.from({ length: 4 }, () =>
            Bun.spawn([process.execPath, child], { env, stdout: 'pipe', stderr: 'pipe' }),
        );
        return Promise.all(
            runs.map(async (run) => {
                const [text, code] = await Promise.all([
                    new Response(run.stdout).text(),
                    run.exited,
                ]);
                return { text, code };
            }),
        );
    }

    test(
        'four processes racing for one identity hit the token endpoint once',
        async () => {
            const outputs = await race();
            expect(outputs.map((output) => output.code)).toEqual([0, 0, 0, 0]);
            expect(outputs.map((output) => output.text)).toEqual(
                Array<string>(4).fill('shared-token'),
            );
            expect(server.requests).toHaveLength(1);
        },
        raceTimeout,
    );

    test(
        'four processes refused the same token renew it once',
        async () => {
            await race();
            issued = 'renewed-token';
            const outputs = await race({ RACE_REJECTED: 'shared-token' });
            expect(outputs.map((output) => output.code)).toEqual([0, 0, 0, 0]);
            expect(outputs.map((output) => output.text)).toEqual(
                Array<string>(4).fill('renewed-token'),
            );
            expect(server.requests).toHaveLength(2);
        },
        raceTimeout,
    );
});
