import { describe, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preparePrivateDirectory } from './private-files.ts';
import { expectedMode } from '../../lib/testing/expected-mode.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';

describe('preparePrivateDirectory', () => {
    test('creates a private folder and a create-once .gitignore', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-private-'));
        const directory = join(root, 'auth');
        const folder = await preparePrivateDirectory(directory, 'state');
        expect((await stat(folder)).mode % 0o1000).toBe(expectedMode(0o700));
        expect(await readFile(join(directory, '.gitignore'), 'utf8')).toBe('*\n');
        await preparePrivateDirectory(directory, 'tokens');
        expect((await readdir(directory)).toSorted()).toEqual(['.gitignore', 'state', 'tokens']);
    });
});

describe('preparePrivateDirectory ownership', () => {
    test('refuses the working directory and its ancestors', async () => {
        for (const directory of ['.', process.cwd(), join(process.cwd(), '..')]) {
            expect(await rejectionOf(preparePrivateDirectory(directory, 'tokens'))).toContain(
                'working directory',
            );
        }
    });

    test('refuses a non-empty folder that it did not create, leaving it untouched', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-foreign-'));
        await writeFile(join(directory, 'notes.txt'), 'mine');
        const before = (await stat(directory)).mode;
        expect(await rejectionOf(preparePrivateDirectory(directory, 'tokens'))).toContain(
            'not created by',
        );
        expect((await stat(directory)).mode).toBe(before);
        expect(await rejectionOf(stat(join(directory, '.gitignore')))).toContain('ENOENT');
        expect(await rejectionOf(stat(join(directory, 'tokens')))).toContain('ENOENT');
    });

    test('refuses a folder whose .gitignore would let logins into Git, leaving it untouched', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-ignore-'));
        await writeFile(join(directory, '.gitignore'), 'custom\n');
        await chmod(directory, 0o755);
        const before = (await stat(directory)).mode;
        expect(await rejectionOf(preparePrivateDirectory(directory, 'tokens'))).toContain(
            'could end up in Git',
        );
        expect(await readFile(join(directory, '.gitignore'), 'utf8')).toBe('custom\n');
        expect((await stat(directory)).mode).toBe(before);
        expect(await readdir(directory)).toEqual(['.gitignore']);
    });

    test('is ready for many processes at once', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-race-'));
        const directory = join(root, 'auth');
        await Promise.all(
            Array.from({ length: 20 }, async () => preparePrivateDirectory(directory, 'tokens')),
        );
        expect((await readdir(directory)).toSorted()).toEqual(['.gitignore', 'tokens']);
    });

    test('leaves an existing parent with other files completely alone', async () => {
        const parent = await mkdtemp(join(tmpdir(), 'pb-parent-'));
        await writeFile(join(parent, 'user.json'), '{}');
        await chmod(parent, 0o755);
        await preparePrivateDirectory(join(parent, 'pw-booty-strap'), 'state');
        expect((await readdir(parent)).toSorted()).toEqual(['pw-booty-strap', 'user.json']);
        expect((await stat(parent)).mode % 0o1000).toBe(expectedMode(0o755));
    });

    test('creates a missing parent privately, holding nothing but the folder', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-parent-'));
        const parent = join(root, '.auth');
        await preparePrivateDirectory(join(parent, 'pw-booty-strap'), 'tokens');
        expect(await readdir(parent)).toEqual(['pw-booty-strap']);
        expect((await stat(parent)).mode % 0o1000).toBe(expectedMode(0o700));
    });

    test.each(['.DS_Store', 'Thumbs.db', 'desktop.ini', '._.gitignore'])(
        'ignores %s when judging ownership',
        async (junk) => {
            const directory = await mkdtemp(join(tmpdir(), 'pb-junk-'));
            await writeFile(join(directory, junk), '');
            await preparePrivateDirectory(directory, 'tokens');
            await preparePrivateDirectory(directory, 'state');
            expect(await readdir(directory)).toContain(junk);
        },
    );

    test('adopts an empty folder and re-uses one that already holds its own entries', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'pb-empty-'));
        await preparePrivateDirectory(directory, 'tokens');
        await mkdir(join(directory, 'state'));
        await preparePrivateDirectory(directory, 'state');
        expect((await stat(directory)).mode % 0o1000).toBe(expectedMode(0o700));
    });
});

describe('preparePrivateDirectory failures', () => {
    test('rethrows a listing error that is not a missing folder', async () => {
        const root = await mkdtemp(join(tmpdir(), 'pb-private-'));
        const file = join(root, 'file');
        await writeFile(file, 'x');
        expect(await rejectionOf(preparePrivateDirectory(file, 'tokens'))).toContain('ENOTDIR');
    });
});
