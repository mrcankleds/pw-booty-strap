import { beforeEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installFakePlaywright } from '../../lib/testing/fake-playwright.ts';
import { temporaryFolder } from '../../lib/testing/temporary-folder.ts';
import { firstLine, readResult, runTemporaryTest } from './temporary-test.ts';

let root = '';
beforeEach(async () => {
    root = await temporaryFolder('pb-temporary-test-');
    await writeFile(join(root, 'package.json'), '{}');
    // Stands in for Playwright: gives back the test file that it was asked to run.
    await installFakePlaywright(
        root,
        `import { readFileSync, writeFileSync } from 'node:fs';
        const { file, results } = JSON.parse(process.env.PW_BOOTY_STRAP_PAGES);
        writeFileSync(results + '/given.json', JSON.stringify(readFileSync(file, 'utf8')));
        console.log('printed');`,
    );
});

/** Runs a temporary test, and reads its results in some way. */
async function run<TResult>(
    read: (results: string, output: string) => Promise<TResult>,
): Promise<TResult> {
    const folder = join(root, 'tests');
    const render = (): string => '// the test';
    return runTemporaryTest(
        { cwd: root, folder, configFile: 'playwright.config.ts', project: undefined, render },
        read,
    );
}

test('runs the file, hands on what it found, and deletes both', async () => {
    let folder = '';
    const found = await run(async (results, output) => {
        folder = results;
        return {
            output: output.trim(),
            given: await readResult<string>(join(results, 'given.json')),
            missing: await readResult(join(results, 'missing.json')),
        };
    });

    expect(found).toEqual({ output: 'printed', given: '// the test', missing: undefined });
    expect(existsSync(folder)).toBe(false);
    expect(await readdir(join(root, 'tests'))).toEqual([]);
});

test('deletes the file when the results cannot be read', async () => {
    await expect(run(async () => Promise.reject(new Error('no results')))).rejects.toThrow(
        'no results',
    );
    expect(await readdir(join(root, 'tests'))).toEqual([]);
});

test('takes the first line with text, without colours', () => {
    expect(firstLine('\n\u001B[31mrefused\u001B[0m\nmore')).toBe('refused');
    expect(firstLine('')).toBe('');
});
