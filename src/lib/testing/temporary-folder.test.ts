import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runExport } from './run-export.ts';
import { temporaryFolder } from './temporary-folder.ts';

test('creates an empty folder of its own each time', async () => {
    const first = await temporaryFolder('pb a & b ');
    const second = await temporaryFolder('pb a & b ');
    expect(first).not.toBe(second);
    expect(basename(first)).toStartWith('pb a & b ');
    expect(await readdir(first)).toEqual([]);
});

test('a run deletes its folders after the last test, even when one fails', async () => {
    const folder = await temporaryFolder('pb-run-');
    const helper = new URL('temporary-folder.ts', import.meta.url).href;
    await writeFile(
        join(folder, 'sample.test.ts'),
        `import { test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { temporaryFolder } from '${helper}';
test('fails', async () => {
    const made = await temporaryFolder('pb-left-');
    writeFileSync(made + '/file.txt', 'x');
    writeFileSync('made.txt', made);
    throw new Error('on purpose');
});`,
    );
    const preload = fileURLToPath(new URL('preload.ts', import.meta.url));
    const run = spawnSync(process.execPath, ['test', '--preload', preload], {
        cwd: folder,
        encoding: 'utf8',
    });
    expect(run.stderr).toContain('on purpose');
    const made = await Bun.file(join(folder, 'made.txt')).text();
    expect(basename(made)).toStartWith('pb-left-');
    expect(existsSync(made)).toBe(false);
}, 60_000);

test('a Node process, as Playwright uses, deletes its folders when it ends', async () => {
    const helper = new URL('temporary-folder.ts', import.meta.url);
    const { stdout, stderr } = await runExport(helper, 'temporaryFolder', ['pb-node-']);
    expect(stderr).toBe('');
    const made = String(JSON.parse(stdout));
    expect(basename(made)).toStartWith('pb-node-');
    expect(existsSync(made)).toBe(false);
});
