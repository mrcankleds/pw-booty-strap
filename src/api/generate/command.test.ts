import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';

/** The command as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('command.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ runGenerateApi }) => {
    process.exitCode = await runGenerateApi(process.argv.slice(2));
});`;

/** Runs the command under Node and returns its exit code and what it wrote to stderr. */
function runCommand(...argv: readonly string[]): { code: number | null; stderr: string } {
    const { status, stderr } = spawnSync('node', ['-e', RUNNER, '--', ENTRY, ...argv], {
        encoding: 'utf8',
    });
    return { code: status, stderr };
}

describe('generate-api flags', () => {
    test.each([
        ['--ofline', '--offline'],
        ['--confg=api.ts', '--config'],
    ])('%s suggests %s', (typed, meant) => {
        const { code, stderr } = runCommand(typed);
        expect(code).toBe(2);
        expect(stderr).toContain(`Did you mean ${meant}?`);
        expect(stderr).toContain('Run with --help for usage.');
    });

    test('an unknown flag that is close to nothing is still explained', () => {
        const { code, stderr } = runCommand('--something-else');
        expect(code).toBe(2);
        expect(stderr).toContain('--something-else');
        expect(stderr).not.toContain('Did you mean');
        expect(stderr).toContain('Run with --help for usage.');
    });
});
