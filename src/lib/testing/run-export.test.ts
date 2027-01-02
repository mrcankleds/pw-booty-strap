import { expect, test } from 'bun:test';
import { realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { runExport } from './run-export.ts';

/** A module with one function for each way that a call can end. */
const SAMPLE = new URL(
    `data:text/javascript,${encodeURIComponent(`
export const command = async (argv) => { console.error(argv.join()); return argv.length; };
export const result = (value) => ({ value, cwd: process.cwd(), bun: 'bun' in process.versions });
export const nothing = () => undefined;
export const fails = () => { throw new Error('no luck'); };`)}`,
);

test('makes a number the exit code, as for a command', async () => {
    expect(await runExport(SAMPLE, 'command', [['--help', '-x']])).toEqual({
        code: 2,
        stdout: '',
        stderr: '--help,-x\n',
    });
});

test('writes any other result as JSON, from Node and in the given folder', async () => {
    const value = `it's %PATH% "q"`;
    // The full name, because Windows can give a short one and macOS a link.
    const cwd = await realpath(tmpdir());
    const { code, stdout } = await runExport(SAMPLE, 'result', [value], cwd);
    expect(code).toBe(0);
    expect(JSON.parse(stdout)).toEqual({ value, cwd, bun: false });
    expect(await runExport(SAMPLE, 'nothing', [])).toEqual({ code: 0, stdout: '', stderr: '' });
});

test('passes on the error of a function that fails', async () => {
    const { code, stderr } = await runExport(SAMPLE, 'fails', []);
    expect(code).toBe(1);
    expect(stderr).toContain('Error: no luck');
});
