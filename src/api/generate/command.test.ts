import { describe, expect, test } from 'bun:test';
import { runExport } from '../../lib/testing/run-export.ts';

const ENTRY = new URL('command.ts', import.meta.url);

describe('generate-api flags', () => {
    test.each([
        ['--ofline', '--offline'],
        ['--confg=api.ts', '--config'],
    ])('%s suggests %s', async (typed, meant) => {
        const { code, stderr } = await runExport(ENTRY, 'runGenerateApi', [[typed]]);
        expect(code).toBe(2);
        expect(stderr).toContain(`Did you mean ${meant}?`);
        expect(stderr).toContain('Run with --help for usage.');
    });

    test('an unknown flag that is close to nothing is still explained', async () => {
        const { code, stderr } = await runExport(ENTRY, 'runGenerateApi', [['--something-else']]);
        expect(code).toBe(2);
        expect(stderr).toContain('--something-else');
        expect(stderr).not.toContain('Did you mean');
        expect(stderr).toContain('Run with --help for usage.');
    });
});
