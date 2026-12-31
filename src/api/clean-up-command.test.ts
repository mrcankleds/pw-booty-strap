import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API_SETTINGS_KEY } from '../lib/settings/index.ts';
import { fakeConfig, installFakePlaywright } from '../lib/testing/fake-playwright.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

/** The command as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('clean-up-command.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ runCleanUp }) => {
    process.exitCode = await runCleanUp(process.argv.slice(3), process.argv[2]);
});`;

/** The text of a config file with one API and these options for all APIs. */
const configFile = (options: string): string =>
    fakeConfig(API_SETTINGS_KEY, `{ api: { shop: {} }, apiOptions: ${options} }`);

let folder = '';
beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'pw-config-clean-up-'));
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
afterAll(async () => {
    await removeFolder(folder);
});

/** Runs the command under Node. */
function runCommand(...argv: readonly string[]): { code: number | null; output: string } {
    const { status, stdout, stderr } = spawnSync('node', ['-e', RUNNER, ENTRY, folder, ...argv], {
        encoding: 'utf8',
    });
    return { code: status, output: stdout + stderr };
}

/** Runs the command and checks its exit code and part of what it says. */
function expectRun(argv: readonly string[], code: number, text: string): void {
    const run = runCommand(...argv);
    expect(run.output).toContain(text);
    expect(run.code).toBe(code);
}

test('explains a wrong flag and shows its help', () => {
    expectRun(['--dryrun'], 2, 'Did you mean --dry-run?');
    expectRun(['--help'], 0, 'playwright/.clean-up/');
});

test('says how to turn clean-up on, and when to generate', () => {
    expectRun(['--config', 'off.mjs'], 1, 'Clean-up is off. Add `apiOptions: { cleanUp: true }`');
    expectRun(['--config', 'on.mjs'], 1, 'is missing. Run `pw-booty-strap generate-api`');
});

test('starts Playwright and passes on how it ended', async () => {
    await mkdir(join(folder, 'tests/api'), { recursive: true });
    await writeFile(join(folder, 'tests/api/clean-up.ts'), '');
    expect(runCommand('--config', 'on.mjs', '--dry-run')).toEqual({
        code: 3,
        output: 'test --config on.mjs list\n',
    });
    expect(runCommand('--config', 'on.mjs').output).toContain('on.mjs remove');
});
