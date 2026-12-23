import { describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { acquireLock, takeoverClaimPath, type ILockOptions } from './file-lock.ts';
import { errorCode } from './shared.ts';

const WARNINGS: string[] = [];

/** Lock options with a short wait. */
function options(overrides: Partial<ILockOptions> = {}): ILockOptions {
    return {
        staleAfter: 60_000,
        timeout: 150,
        clock: Date.now,
        log: { debug: () => undefined, warn: (message) => WARNINGS.push(message) },
        label: 'thing',
        ...overrides,
    };
}

describe('acquireLock', () => {
    test('a second taker waits, then times out; release is safe to repeat', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        const path = join(root, 'x.lock');
        const release = await acquireLock(path, options());
        expect(await rejectionOf(acquireLock(path, options()))).toContain(
            'Timed out waiting for the thing lock',
        );
        await unlink(path);
        await release();
        const again = await acquireLock(path, options());
        await again();
    });

    test('a stale lock is removed with a warning', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        const path = join(root, 'x.lock');
        await writeFile(path, '');
        const old = new Date(Date.now() - 10_000);
        await utimes(path, old, old);
        const release = await acquireLock(path, options({ staleAfter: 1000 }));
        expect(WARNINGS.some((line) => line.includes('stale thing lock'))).toBe(true);
        await release();
    });

    test('release leaves a lock that another holder has since taken', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        const path = join(root, 'x.lock');
        const release = await acquireLock(path, options());
        expect((await readFile(path, 'utf8')).length).toBeGreaterThan(0);
        await writeFile(path, 'another-owner');
        await release();
        expect(await readFile(path, 'utf8')).toBe('another-owner');
    });

    test('a held lock is kept fresh, so a slow holder is not taken over', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        const path = join(root, 'x.lock');
        const release = await acquireLock(path, options({ staleAfter: 90 }));
        const old = new Date(Date.now() - 10_000);
        await utimes(path, old, old);
        await new Promise((resolve) => {
            setTimeout(resolve, 60);
        });
        expect((await stat(path)).mtimeMs).toBeGreaterThan(Date.now() - 1000);
        expect(
            await rejectionOf(acquireLock(path, options({ staleAfter: 90, timeout: 200 }))),
        ).toContain('Timed out');
        await release();
    });

    test('concurrent waiters take over one stale lock one at a time', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        const path = join(root, 'x.lock');
        await writeFile(path, 'crashed');
        const old = new Date(Date.now() - 10_000);
        await utimes(path, old, old);
        let active = 0;
        let most = 0;
        await Promise.all(
            Array.from({ length: 6 }, async () => {
                const release = await acquireLock(
                    path,
                    options({ staleAfter: 1000, timeout: 5000 }),
                );
                active += 1;
                most = Math.max(most, active);
                await new Promise((resolve) => {
                    setTimeout(resolve, 15);
                });
                active -= 1;
                await release();
            }),
        );
        expect(most).toBe(1);
    });

    test('a takeover claim left by a crashed process is removed and does not block', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        const path = join(root, 'x.lock');
        const old = new Date(Date.now() - 10_000);
        await writeFile(path, '');
        await utimes(path, old, old);
        const claim = takeoverClaimPath(path, { text: '', mtimeMs: (await stat(path)).mtimeMs });
        await writeFile(claim, '');
        await utimes(claim, old, old);
        const release = await acquireLock(path, options({ staleAfter: 1000, timeout: 2000 }));
        await release();
        expect(await readdir(root)).toEqual([]);
    });

    test('a failure other than an existing lock is rethrown', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-lock-'));
        expect(
            await rejectionOf(acquireLock(join(root, 'missing', 'x.lock'), options())),
        ).toContain('ENOENT');
    });

    test('errorCode reads codes only from error-like values', () => {
        expect(errorCode({ code: 'EEXIST' })).toBe('EEXIST');
        expect(errorCode('EEXIST')).toBeUndefined();
    });
});
