import { beforeAll, beforeEach, expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { API_SETTINGS_KEY } from '../lib/settings/index.ts';
import { fakeConfig, installFakePlaywright } from '../lib/testing/fake-playwright.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';
import { runExport } from '../lib/testing/run-export.ts';
import { temporaryFolder } from '../lib/testing/temporary-folder.ts';

/** The text of a config file with one API and these options for all APIs. */
const configFile = (options: string): string =>
    fakeConfig(API_SETTINGS_KEY, `{ api: { shop: {} }, apiOptions: ${options} }`);

let folder = '';
beforeAll(async () => {
    folder = await temporaryFolder('pw-config-clean-up-');
    await writeFile(join(folder, 'package.json'), '{ "type": "module" }');
    await writeFile(join(folder, 'off.mjs'), configFile('{}'));
    await writeFile(join(folder, 'on.mjs'), configFile('{ cleanUp: true }'));
    // A stand-in for Playwright that shows how it was started.
    await installFakePlaywright(
        folder,
        "console.log(process.argv.slice(2).join(' '), process.env.PW_BOOTY_STRAP_CLEAN_UP); process.exit(3);",
    );
});
// Each test starts without generated files.
beforeEach(async () => {
    await removeFolder(join(folder, 'tests'));
});

/** Runs the command under Node. */
async function runCommand(
    ...argv: readonly string[]
): Promise<{ code: number | null; output: string }> {
    const command = new URL('clean-up-command.ts', import.meta.url);
    const { code, stdout, stderr } = await runExport(command, 'runCleanUp', [argv, folder]);
    return { code, output: stdout + stderr };
}

/** Runs the command and checks its exit code and part of what it says. */
async function expectRun(argv: readonly string[], code: number, text: string): Promise<void> {
    const run = await runCommand(...argv);
    expect(run.output).toContain(text);
    expect(run.code).toBe(code);
}

test('explains a wrong flag and shows its help', async () => {
    await expectRun(['--dryrun'], 2, 'Did you mean --dry-run?');
    await expectRun(['--help'], 0, 'playwright/.clean-up/');
});

test('says how to turn clean-up on, and when to generate', async () => {
    await expectRun(
        ['--config', 'off.mjs'],
        1,
        'Clean-up is off. Add `apiOptions: { cleanUp: true }`',
    );
    await expectRun(['--config', 'on.mjs'], 1, 'is missing. Run `pw-booty-strap generate-api`');
});

test('starts Playwright and passes on how it ended', async () => {
    await mkdir(join(folder, 'tests/api'), { recursive: true });
    await writeFile(join(folder, 'tests/api/clean-up.ts'), '');
    expect(await runCommand('--config', 'on.mjs', '--dry-run')).toEqual({
        code: 3,
        output: 'test --config on.mjs list\n',
    });
    expect((await runCommand('--config', 'on.mjs')).output).toContain('on.mjs remove');
});
