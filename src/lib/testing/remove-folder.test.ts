import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from './remove-folder.ts';

test('deletes a folder with its contents, and accepts a missing one', async () => {
    const root = await mkdtemp(join(tmpdir(), 'remove-folder-'));
    const folder = join(root, 'a');
    await mkdir(join(folder, 'b'), { recursive: true });
    await writeFile(join(folder, 'b', 'file.txt'), 'x');

    await removeFolder(folder);
    expect(await readdir(root)).toEqual([]);

    await removeFolder(root);
    await removeFolder(root);
});
