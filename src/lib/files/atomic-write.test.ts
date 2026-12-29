import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectedMode } from '../testing/expected-mode.ts';
import { writeFileAtomic, writeFileAtomicIfChanged } from './atomic-write.ts';
import { removeFolder } from '../testing/remove-folder.ts';

describe('atomic writes', () => {
    let root = '';

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), 'atomic-write-'));
    });

    afterEach(async () => {
        await removeFolder(root);
    });

    test('writeFileAtomic creates folders and leaves no temporary file', async () => {
        const target = join(root, 'a', 'b', 'file.txt');
        await writeFileAtomic(target, 'hello');
        expect(await readFile(target, 'utf8')).toBe('hello');
        expect(await readdir(join(root, 'a', 'b'))).toEqual(['file.txt']);
    });

    test('writeFileAtomic replaces existing content', async () => {
        const target = join(root, 'file.txt');
        await writeFileAtomic(target, 'one');
        await writeFileAtomic(target, 'two');
        expect(await readFile(target, 'utf8')).toBe('two');
    });

    test('writeFileAtomic applies the requested mode', async () => {
        const target = join(root, 'secret.txt');
        await writeFileAtomic(target, 'x', { mode: 0o600 });
        expect((await stat(target)).mode & 0o777).toBe(expectedMode(0o600));
    });

    test('writeFileAtomic cleans up and rethrows when the rename fails', async () => {
        // The target is a non-empty directory, so the rename cannot succeed.
        const target = join(root, 'dir');
        await writeFileAtomic(join(target, 'inner.txt'), 'x');
        await expect(writeFileAtomic(target, 'y')).rejects.toThrow();
        expect(await readdir(root)).toEqual(['dir']);
    });

    test('writeFileAtomicIfChanged reports whether it wrote', async () => {
        const target = join(root, 'file.txt');
        expect(await writeFileAtomicIfChanged(target, 'same')).toBe(true);
        expect(await writeFileAtomicIfChanged(target, 'same')).toBe(false);
        expect(await writeFileAtomicIfChanged(target, 'different')).toBe(true);
        expect(await readFile(target, 'utf8')).toBe('different');
    });
});
