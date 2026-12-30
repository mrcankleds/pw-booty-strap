import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { cp, mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { removeFolder } from './lib/testing/remove-folder.ts';

// Each test starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const CLI = path.join(import.meta.dir, 'cli.ts');

/** Runs the CLI in a child process and collects its output and exit code. */
const run = async (...args: string[]) => runWith('bun', ...args);

/** Runs the CLI under the given runtime. */
const runWith = async (runtime: 'bun' | 'node', ...args: string[]) => {
    const proc = Bun.spawn([runtime, CLI, ...args], { stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
    ]);
    return { stdout, stderr, code };
};

let workDir = '';
beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'pw-bootstrap-'));
});
afterEach(async () => {
    await removeFolder(workDir);
});

describe('cli', () => {
    // `docs-quality.test.ts` checks that each of these pages lists every flag.
    test.each([
        ['', '[directory] [options]'],
        ['add', '[directory] [options]'],
        ['generate', 'generate [options]'],
        ['generate-api', 'generate-api [options]'],
        ['generate-ui', 'generate-ui [options]'],
        ['draft', 'draft <address...> [options]'],
        ['clean-up', 'clean-up [options]'],
    ])('"%s --help" says how to use it and exits 0', async (command, usage) => {
        const args = command === '' ? [] : [command];
        const { stdout, code } = await runWith('node', ...args, '--help');
        expect(code).toBe(0);
        expect(stdout).toContain(`Usage: pw-booty-strap ${usage}\n`);
    });

    // `yarn dlx` installs no peer dependencies.
    test('starts and creates a project where Playwright is not installed', async () => {
        const root = path.join(import.meta.dir, '..');
        for (const entry of ['src', 'templates', 'package.json']) {
            await cp(path.join(root, entry), path.join(workDir, 'package', entry), {
                recursive: true,
            });
        }
        const cli = path.join(workDir, 'package', 'src', 'cli.ts');
        const target = path.join(workDir, 'shop');
        const proc = Bun.spawn(['node', cli, target, '--pom', '--browsers', 'chromium,msedge'], {
            stdout: 'pipe',
            stderr: 'pipe',
        });
        const [stderr, code] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
        expect(stderr).toBe('');
        expect(code).toBe(0);
        expect(await readdir(target)).toContain('playwright.config.ts');
    });

    test('--help states the literal defaults', async () => {
        const { stdout } = await run('--help');
        expect(stdout).toContain('(default: chromium)');
        expect(stdout).toContain('else npm)');
    });

    test('invalid option exits 2 with a helpful message', async () => {
        const { stderr, code } = await run(path.join(workDir, 'p'), '--browsers', 'edge');
        expect(code).toBe(2);
        expect(stderr).toContain('Unknown browser "edge"');
    });

    test('unknown flag exits 2', async () => {
        const { stderr, code } = await run('--nope');
        expect(code).toBe(2);
        expect(stderr).toContain('--help');
    });

    test('generates a project and prints next steps', async () => {
        const target = path.join(workDir, 'cli out');
        const { stdout, code } = await run(target, '-b', 'chromium,firefox', '-p', 'bun');
        expect(code).toBe(0);
        expect(stdout).toContain('bun install');
        expect(stdout).toContain('bunx playwright install chromium firefox');
    });

    for (const flag of ['--pom', '--api', '--auth']) {
        test(`${flag} says how to install this checkout before installing`, async () => {
            const { stdout, code } = await run(path.join(workDir, 'local'), flag, '-p', 'pnpm');
            expect(code).toBe(0);
            const root = path.resolve(import.meta.dir, '..');
            const steps = stdout.split('\n').map((line) => line.trim());
            const at = steps.indexOf('pnpm install');
            expect(steps[at - 3]).toStartWith('npm pack ');
            expect(steps[at - 3]).toContain(root);
            const renamed =
                /^node -e "require\('fs'\)\.renameSync\('pw-booty-strap-[\d.]+\.tgz', '(\S+\.tgz)'\)"$/u.exec(
                    steps[at - 2] ?? '',
                )?.[1];
            expect(renamed).toMatch(/^pw-booty-strap-\d{13}\.tgz$/u);
            expect(steps[at - 1]).toBe(
                `npm pkg set devDependencies.pw-booty-strap=file:./${renamed ?? ''}`,
            );
        });
    }

    test('a plain project installs this checkout for defineEnv', async () => {
        const { stdout, code } = await run(path.join(workDir, 'plain'));
        expect(code).toBe(0);
        expect(stdout).toContain('npm pack');
        expect(stdout).toContain('checkout');
    });

    test('--dry-run lists files and writes nothing', async () => {
        const target = path.join(workDir, 'planned');
        const { stdout, code } = await run(target, '--dry-run');
        expect(code).toBe(0);
        const lines = stdout.trim().split('\n');
        expect(lines).toContain('playwright.config.ts');
        expect(lines).toContain('tests/example.spec.ts');
        expect(await readdir(workDir)).toEqual([]);
    });

    test('--pom --dry-run lists the page object', async () => {
        const { stdout, code } = await run(path.join(workDir, 'pom'), '--pom', '--dry-run');
        expect(code).toBe(0);
        expect(stdout.trim().split('\n')).toContain('tests/pages/example.page.ts');
    });

    test('--lint does not write beside an ESLint config of another name', async () => {
        await writeFile(path.join(workDir, 'eslint.config.js'), '');
        const { stderr, code } = await run(workDir, '--lint');
        expect(code).toBe(2);
        expect(stderr).toContain('  - eslint.config.js');
        expect(await readdir(workDir)).toEqual(['eslint.config.js']);
        expect((await run(workDir)).code).toBe(0);
    });

    test('--api --dry-run lists the config and the schema folder', async () => {
        const { stdout, code } = await run(path.join(workDir, 'api'), '--api', '--dry-run');
        expect(code).toBe(0);
        const lines = stdout.trim().split('\n');
        expect(lines.filter((line) => line.includes('.config.'))).toEqual(['playwright.config.ts']);
        expect(lines).toContain('docs/api-schema/README.md');
    });

    test.each([
        [['--pom', '--api'], 'npm run generate'],
        [['--pom'], 'npm run ui:generate'],
        [['--api'], 'npm run api:generate'],
    ])('%p prints one command that generates', async (flags, command) => {
        const { stdout } = await run(path.join(workDir, 'one'), ...flags, '-p', 'npm');
        const steps = stdout.split('\n').map((line) => line.trim());
        expect(steps.filter((line) => line.includes('generate'))).toEqual([command]);
    });

    test.each(['node', 'bun'] as const)(
        'generate-api under %s reports a missing config and exits 1',
        async (runtime) => {
            const { stderr, code } = await runWith(
                runtime,
                'generate-api',
                '--config',
                path.join(workDir, 'none.ts'),
            );
            expect(code).toBe(1);
            expect(stderr).toContain('Config file not found');
        },
    );

    test('generate-api rejects an unknown flag with exit 2', async () => {
        const { stderr, code } = await runWith('node', 'generate-api', '--nope');
        expect(code).toBe(2);
        expect(stderr).toContain('--help');
    });

    test('--dry-run reports conflicts and exits 2', async () => {
        const target = path.join(workDir, 'taken');
        await mkdir(target);
        await writeFile(path.join(target, 'playwright.config.js'), '');
        const { stderr, code } = await run(target, '--dry-run');
        expect(code).toBe(2);
        expect(stderr).toContain('playwright.config.js');
        expect(await readdir(target)).toEqual(['playwright.config.js']);
    });

    test('--verbose prints template decisions to stderr only', async () => {
        const { stdout, stderr, code } = await run(
            path.join(workDir, 'v'),
            '--verbose',
            '--dry-run',
        );
        expect(code).toBe(0);
        expect(stderr).toContain('[pw-booty-strap:templates]');
        expect(stdout).not.toContain('[pw-booty-strap');
    });

    test('PW_BOOTY_STRAP_LOG=debug enables the same output', async () => {
        const proc = Bun.spawn(['bun', CLI, path.join(workDir, 'e'), '--dry-run'], {
            env: { ...process.env, PW_BOOTY_STRAP_LOG: 'debug' },
            stdout: 'pipe',
            stderr: 'pipe',
        });
        const stderr = await new Response(proc.stderr).text();
        await proc.exited;
        expect(stderr).toContain('[pw-booty-strap:templates]');
    });

    test('the cd hint quotes spaces, quotes, dollars and backticks for the current shell', async () => {
        const name = "it's a $HOME `x` dir";
        const proc = Bun.spawn(['bun', CLI, name], {
            cwd: workDir,
            stdout: 'pipe',
            stderr: 'pipe',
        });
        const stdout = await new Response(proc.stdout).text();
        expect(await proc.exited).toBe(0);
        expect(stdout).toContain(
            process.platform === 'win32'
                ? 'cd "it\'s a $HOME `x` dir"'
                : // eslint-disable-next-line no-restricted-syntax -- the other branch covers Windows
                  "cd 'it'\\''s a $HOME `x` dir'",
        );
    });

    test('an expected file system error prints one line without a stack', async () => {
        const blocker = path.join(workDir, 'file');
        await writeFile(blocker, 'x');
        // Under Node, as users run it, so that the code is the same on every system.
        const { stderr, code } = await runWith('node', path.join(blocker, 'sub'));
        expect(code).toBe(1);
        expect(stderr).toContain('ENOTDIR');
        expect(stderr.trim().split('\n')).toHaveLength(1);
        expect(stderr).not.toContain('    at ');
    });

    // Windows reports a name that is too long with another code.
    test.skipIf(process.platform === 'win32')(
        'a name that is too long prints one line',
        async () => {
            const { stderr, code } = await runWith('node', path.join(workDir, 'x'.repeat(300)));
            expect(code).toBe(1);
            expect(stderr).toContain('ENAMETOOLONG');
            expect(stderr.trim().split('\n')).toHaveLength(1);
        },
    );
});

describe('cli words and flags', () => {
    /** Runs the CLI inside the temporary folder, so that relative directories land there. */
    const runInWorkDir = async (...args: string[]) => {
        const proc = Bun.spawn(['bun', CLI, ...args], {
            cwd: workDir,
            stdout: 'pipe',
            stderr: 'pipe',
        });
        const [stdout, stderr, code] = await Promise.all([
            new Response(proc.stdout).text(),
            new Response(proc.stderr).text(),
            proc.exited,
        ]);
        return { stdout, stderr, code };
    };

    test('--version prints the package version', async () => {
        const manifest: unknown = await Bun.file(
            path.join(import.meta.dir, '..', 'package.json'),
        ).json();
        const { stdout, code } = await run('--version');
        expect(code).toBe(0);
        expect(manifest).toMatchObject({ version: stdout.trim() });
    });

    for (const [word, meant] of [
        ['help', '--help'],
        ['version', '--version'],
        ['genrate', 'generate?'],
        ['generat-api', 'generate-api'],
        ['init', 'just a folder name'],
        ['install', 'Did you mean --install?'],
        ['create', 'just a folder name'],
        ['new', 'just a folder name'],
    ] as const) {
        test(`${word} is rejected and creates nothing`, async () => {
            const { stderr, code } = await runInWorkDir(word);
            expect(code).toBe(2);
            expect(stderr).toContain(meant);
            expect(stderr).toContain(`./${word}`);
            expect(await readdir(workDir)).toEqual([]);
        });
    }

    test('a mistyped command with its own flags still names the command', async () => {
        const { stderr, code } = await runInWorkDir('generat-api', '--offline');
        expect(code).toBe(2);
        expect(stderr).toContain('generate-api');
        expect(await readdir(workDir)).toEqual([]);
    });

    test('generate-api after an option is rejected, not scaffolded', async () => {
        const { stderr, code } = await runInWorkDir('--verbose', 'generate-api');
        expect(code).toBe(2);
        expect(stderr).toContain('first');
        expect(await readdir(workDir)).toEqual([]);
    });

    for (const directory of [
        './help',
        './init',
        './generate-api',
        'app',
        'api',
        'e2e',
        'tests',
        'my-app',
    ]) {
        test(`${directory} is a folder`, async () => {
            const { code } = await runInWorkDir(directory);
            expect(code).toBe(0);
            expect(await readdir(path.join(workDir, directory))).not.toEqual([]);
        });
    }

    test('a close unknown flag gets a suggestion', async () => {
        const { stderr, code } = await runInWorkDir('--verbos');
        expect(code).toBe(2);
        expect(stderr).toContain('Did you mean --verbose?');
        expect(await readdir(workDir)).toEqual([]);
    });
});
