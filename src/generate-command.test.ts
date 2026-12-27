import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runGenerate } from './generate-command.ts';
import { removeFolder } from './lib/testing/remove-folder.ts';
import { LOGGER } from './log/index.ts';

const LOGGED: string[] = [];
const SPIES = (['error', 'warn', 'info'] as const).map((level) =>
    spyOn(LOGGER, level).mockImplementation((message) => {
        LOGGED.push(`${level}: ${message}`);
    }),
);

let dir = '';
beforeEach(async () => {
    LOGGED.length = 0;
    dir = await mkdtemp(path.join(tmpdir(), 'pw generate '));
});
afterEach(async () => {
    await removeFolder(dir);
});
afterAll(() => {
    for (const spy of SPIES) {
        spy.mockRestore();
    }
});

const OWN_CONFIG = JSON.stringify(path.join(import.meta.dir, 'define-config.ts'));

/** Writes a config with these settings, which uses this package's `defineConfig`. */
const useConfig = async (settings: string, file = 'playwright.config.ts'): Promise<void> => {
    await writeFile(
        path.join(dir, file),
        `import { defineConfig } from ${OWN_CONFIG};\nexport default defineConfig(${settings});\n`,
    );
};

const API = "api: { shop: { schema: 'none.yaml' } }";
const UI = 'ui: {}';

/** Runs the command with stand-ins for its parts, and lists the calls to them. */
const run = async (argv: readonly string[], codes = { api: 0, ui: 0 }) => {
    const calls: string[] = [];
    const part =
        (name: 'api' | 'ui') =>
        async (flags: readonly string[], cwd?: string): Promise<number> => {
            await Promise.resolve();
            expect(cwd).toBe(dir);
            calls.push([name, ...flags].join(' '));
            return codes[name];
        };
    const code = await runGenerate(argv, { api: part('api'), ui: part('ui') }, dir);
    return { code, calls };
};

describe('generate', () => {
    test('runs the API part first, then the UI part', async () => {
        await useConfig(`{ ${UI}, ${API} }`);
        expect(await run([])).toEqual({
            code: 0,
            calls: ['api --config=playwright.config.ts', 'ui --config=playwright.config.ts'],
        });
        expect(LOGGED).toEqual([]);
    });

    test('gives each part its own flags', async () => {
        await useConfig(`{ ${API}, ${UI} }`, 'ci.config.ts');
        const argv = ['--config', 'ci.config.ts', '--offline', '--project', 'chromium'];
        expect((await run(argv)).calls).toEqual([
            'api --config=ci.config.ts --offline',
            'ui --config=ci.config.ts --project=chromium',
        ]);
    });

    test.each([
        [API, ['api --config=playwright.config.ts'], 'Skipped the UI tests'],
        [UI, ['ui --config=playwright.config.ts'], 'Skipped the API client'],
    ])('with only %s, says what it skips', async (settings, calls, message) => {
        await useConfig(`{ ${settings} }`);
        expect(await run([])).toEqual({ code: 0, calls });
        expect(LOGGED).toHaveLength(1);
        expect(LOGGED[0]).toContain(message);
    });

    test('stops when the API part fails, and passes its exit code on', async () => {
        await useConfig(`{ ${API}, ${UI} }`);
        const { code, calls } = await run([], { api: 2, ui: 0 });
        expect(code).toBe(2);
        expect(calls).toHaveLength(1);
        expect(LOGGED).toEqual(['error: No UI tests were written, because the API part failed.']);
    });

    test('fails when the UI part does', async () => {
        await useConfig(`{ ${API}, ${UI} }`);
        expect((await run([], { api: 0, ui: 1 })).code).toBe(1);
    });

    test.each([
        ['{}', 'neither `api` nor `ui`'],
        ['{ api: {} }', 'neither `api` nor `ui`'],
    ])('explains a config with nothing to generate: %s', async (settings, message) => {
        await useConfig(settings);
        expect(await run([])).toEqual({ code: 1, calls: [] });
        expect(LOGGED[0]).toContain(message);
    });

    test("explains a config with Playwright's own defineConfig, and one that is missing", async () => {
        expect((await run([])).code).toBe(1);
        expect(LOGGED[0]).toContain('Config file not found');
        await writeFile(path.join(dir, 'own.config.ts'), `export default { ${API} };`);
        expect(await run(['--config', 'own.config.ts'])).toEqual({ code: 1, calls: [] });
        expect(LOGGED[1]).toContain("does not use this package's `defineConfig`");
    });

    test('runs the real commands', async () => {
        const generate = async (...flags: readonly string[]) => {
            const cli = path.join(import.meta.dir, 'cli.ts');
            const proc = Bun.spawn(['bun', cli, 'generate', ...flags], {
                cwd: dir,
                stdout: 'pipe',
                stderr: 'pipe',
            });
            const stderr = await new Response(proc.stderr).text();
            return { stderr, code: await proc.exited };
        };
        await useConfig(`{ ${API}, ${UI} }`);
        await useConfig(`{ ${UI} }`, 'ui.config.ts');
        const [both, onlyUi] = await Promise.all([
            generate(),
            generate('--config', 'ui.config.ts'),
        ]);
        expect(both.code).toBe(1);
        expect(both.stderr).toContain('none.yaml');
        expect(both.stderr).toContain('the API part failed');
        expect(onlyUi.code).toBe(1);
        expect(onlyUi.stderr).toContain('tests/pages/index');
    }, 30_000);

    test('--help says what it does, and a mistyped flag is refused', async () => {
        expect((await run(['--help'])).code).toBe(0);
        expect(LOGGED[0]).toContain('Usage: pw-booty-strap generate [options]');
        expect((await run(['--ofline'])).code).toBe(2);
        expect(LOGGED[1]).toContain('Did you mean --offline?');
    });
});
