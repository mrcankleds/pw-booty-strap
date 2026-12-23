import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GENERATED_MARKER } from './source-text.ts';
import { FileWriter } from './FileWriter.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

let directory = '';

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'pb-writer-'));
});

afterEach(async () => {
    await removeFolder(directory);
});

describe('FileWriter', () => {
    test('record lists a file that something else wrote', () => {
        const writer = new FileWriter(directory);
        writer.record('docs/api-schema/snapshots/users.json');
        expect(writer.written).toEqual(['docs/api-schema/snapshots/users.json']);
    });

    test('writeOnce creates a file and never replaces it', async () => {
        const writer = new FileWriter(directory);
        const path = join(directory, 'a', 'auth.ts');
        await writer.writeOnce(path, 'one');
        await writer.writeOnce(path, 'two');
        expect(await readFile(path, 'utf8')).toBe('one');
        expect(writer.written).toEqual([join('a', 'auth.ts')]);
    });

    test('writeGenerated rewrites its own files and reports only real changes', async () => {
        const writer = new FileWriter(directory);
        const path = join(directory, 'index.ts');
        await writer.writeGenerated(path, `${GENERATED_MARKER}\none`);
        await writer.writeGenerated(path, `${GENERATED_MARKER}\none`);
        await writer.writeGenerated(path, `${GENERATED_MARKER}\ntwo`);
        expect(await readFile(path, 'utf8')).toBe(`${GENERATED_MARKER}\ntwo`);
        expect(writer.written).toEqual(['index.ts', 'index.ts']);
    });

    test("writeGenerated leaves a user's file alone, with a warning", async () => {
        const writer = new FileWriter(directory);
        const path = join(directory, 'index.ts');
        await writeFile(path, 'mine');
        await writer.writeGenerated(path, `${GENERATED_MARKER}\nnew`);
        expect(await readFile(path, 'utf8')).toBe('mine');
        expect(writer.written).toEqual([]);
        expect(writer.warnings[0]).toContain('index.ts');
    });

    test('removeStale deletes only generated files that are no longer current', async () => {
        const writer = new FileWriter(directory);
        const folder = join(directory, 'tests');
        await mkdir(join(folder, 'gone'), { recursive: true });
        await mkdir(join(folder, 'mixed'));
        for (const file of ['old.spec.ts', 'current.spec.ts', 'gone/a.ts', 'mixed/a.ts']) {
            await writeFile(join(folder, file), `${GENERATED_MARKER}\n`);
        }
        await writeFile(join(folder, 'mine.spec.ts'), '// mine');
        await writeFile(join(folder, 'mixed', 'mine.ts'), '// mine');

        await writer.removeStale(folder, (path) => path === join(folder, 'current.spec.ts'));

        const left = await readdir(folder, { recursive: true });
        expect(left.toSorted()).toEqual([
            'current.spec.ts',
            'mine.spec.ts',
            'mixed',
            join('mixed', 'mine.ts'),
        ]);
        expect(writer.deleted.toSorted()).toEqual(
            ['gone/a.ts', 'mixed/a.ts', 'old.spec.ts'].map((file) => join('tests', file)),
        );
        expect(writer.written).toEqual([]);
    });

    test('removeStale leaves an empty or missing folder as it is', async () => {
        const writer = new FileWriter(directory);
        const folder = join(directory, 'tests');
        await writer.removeStale(folder, () => false);
        await mkdir(folder);
        await writer.removeStale(folder, () => false);
        expect(await readdir(directory)).toEqual(['tests']);
        expect(writer.deleted).toEqual([]);
    });
});
