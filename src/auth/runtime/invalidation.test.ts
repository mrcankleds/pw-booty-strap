import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineIdentities } from '../define.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { IdentityManager } from './IdentityManager.ts';
import { TokenStore } from './token-store/index.ts';
import type { IToken, ITokenProvider } from '../types.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

let directory = '';
beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'pb-invalidation-'));
});
afterEach(async () => {
    await removeFolder(directory);
});

/** A provider whose first call waits until the test lets it finish. */
class GatedProvider implements ITokenProvider {
    public readonly kind = 'gated';
    public readonly fingerprint = ['fixed'];
    public calls = 0;
    private readonly started = Promise.withResolvers<null>();
    private readonly gate = Promise.withResolvers<null>();

    public constructor(public readonly persist: boolean) {}

    public async acquire(): Promise<IToken> {
        this.calls += 1;
        const call = this.calls;
        if (call === 1) {
            this.started.resolve(null);
            await this.gate.promise;
        }
        return { accessToken: `token-${String(call)}`, tokenType: 'Bearer' };
    }

    public async untilStarted(): Promise<void> {
        await this.started.promise;
    }

    public finish(error?: Error): void {
        if (error === undefined) {
            this.gate.resolve(null);
        } else {
            this.gate.reject(error);
        }
    }
}

/** Creates a store over the test's directory. */
function makeStore(): TokenStore {
    return new TokenStore({
        directory,
        refreshBefore: 0,
        log: { debug: () => undefined, warn: () => undefined },
    });
}

for (const persist of [false, true]) {
    describe(`invalidate during an acquisition, persist=${String(persist)}`, () => {
        test('older work does not repopulate the cache', async () => {
            const provider = new GatedProvider(persist);
            const store = makeStore();
            const before = store.get('a', 'default', provider);
            await provider.untilStarted();
            await store.invalidate('a', 'default', provider);
            provider.finish();
            expect((await before).accessToken).toBe('token-1');
            expect((await store.get('a', 'default', provider)).accessToken).toBe('token-2');
            expect((await store.get('a', 'default', provider)).accessToken).toBe('token-2');
        });

        test('a get made afterwards does not join older work, and shares the newer', async () => {
            const provider = new GatedProvider(persist);
            const store = makeStore();
            const before = store.get('a', 'default', provider);
            await provider.untilStarted();
            await store.invalidate('a', 'default', provider);
            const after = [
                store.get('a', 'default', provider),
                store.get('a', 'default', provider),
            ];
            provider.finish();
            expect((await before).accessToken).toBe('token-1');
            expect((await Promise.all(after)).map((token) => token.accessToken)).toEqual([
                'token-2',
                'token-2',
            ]);
            expect((await store.get('a', 'default', provider)).accessToken).toBe('token-2');
            expect(provider.calls).toBe(2);
        });

        test('a failure of older work does not fail a later get', async () => {
            const provider = new GatedProvider(persist);
            const store = makeStore();
            const before = rejectionOf(store.get('a', 'default', provider));
            await provider.untilStarted();
            await store.invalidate('a', 'default', provider);
            const after = store.get('a', 'default', provider);
            provider.finish(new Error('old failure'));
            expect(await before).toContain('old failure');
            expect((await after).accessToken).toBe('token-2');
        });

        test('an invalidation before the first get, or repeated, leaves caching working', async () => {
            const provider = new GatedProvider(persist);
            provider.finish();
            const store = makeStore();
            await store.invalidate('a', 'default', provider);
            await store.invalidate('a', 'default', provider);
            await store.get('a', 'default', provider);
            await store.get('a', 'default', provider);
            expect(provider.calls).toBe(1);
        });

        test('a pending refresh does not repopulate the cache', async () => {
            const gate = Promise.withResolvers<null>();
            const started = Promise.withResolvers<null>();
            let acquired = 0;
            const provider: ITokenProvider = {
                kind: 'refreshing',
                fingerprint: ['fixed'],
                persist,
                acquire: async () => {
                    acquired += 1;
                    return Promise.resolve({
                        accessToken: `new-${String(acquired)}`,
                        tokenType: 'B',
                    });
                },
                refresh: async () => {
                    started.resolve(null);
                    await gate.promise;
                    return { accessToken: 'refreshed', tokenType: 'B' };
                },
            };
            const store = makeStore();
            await store.get('a', 'default', provider);
            const before = store.get('a', 'default', provider, { rejected: () => true });
            await started.promise;
            await store.invalidate('a', 'default', provider);
            gate.resolve(null);
            expect((await before).accessToken).toBe('refreshed');
            // The next call acquires: it neither reuses nor refreshes what was invalidated.
            expect((await store.get('a', 'default', provider)).accessToken).toBe('new-2');
        });

        test('a refusal made afterwards does not join an older renewal', async () => {
            const provider = new GatedProvider(persist);
            const identities = defineIdentities({ a: { token: provider } }, { directory });
            const manager = new IdentityManager(identities);
            const before = manager.resolve('a', 'default', { rejected: () => true });
            await provider.untilStarted();
            await manager.invalidate('a');
            const after = manager.resolve('a', 'default', { rejected: () => true });
            provider.finish();
            await before;
            expect((await after).accessToken).toBe('token-2');
        });
    });
}

test('invalidate deletes the file that other stores read', async () => {
    const provider = new GatedProvider(true);
    provider.finish();
    const store = makeStore();
    await store.get('a', 'default', provider);
    await store.invalidate('a', 'default', provider);
    expect(await readdir(join(directory, 'tokens'))).toEqual([]);
    expect((await makeStore().get('a', 'default', provider)).accessToken).toBe('token-2');
});
