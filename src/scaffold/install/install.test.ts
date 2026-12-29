// `--install`. The programs that it starts are stand-ins, so nothing is installed or downloaded.

import { afterEach, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LOGGER } from '../../log/index.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';
import {
    previewCommands,
    reportProblem,
    runCommands,
    windowsArguments,
    type TCommand,
} from './install.ts';

// Each test starts processes, which takes longer than the default limit on a slow machine.
setDefaultTimeout(60_000);

const REPO = path.join(import.meta.dir, '..', '..', '..');
const CLI = path.join(REPO, 'src', 'cli.ts');

/** The package managers and the programs that run a package's command. */
const PROGRAMS = ['npm', 'npx', 'pnpm', 'yarn', 'bun', 'bunx'] as const;

/** A stand-in that writes down how it was started, and fails when it is told to. */
const STAND_IN = `const fs = require('node:fs');
const words = process.argv.slice(2);
fs.appendFileSync(process.env.STAND_IN_LOG, JSON.stringify({
    words, cwd: process.cwd(), npxPackage: process.env.npm_config_package,
}) + '\\n');
if (words[1] === 'pack') {
    const { name, version } = JSON.parse(fs.readFileSync(words[2] + '/package.json', 'utf8'));
    fs.writeFileSync(name + '-' + version + '.tgz', '');
}
process.exit(words.join(' ').includes(process.env.STAND_IN_FAILS || '\\0') ? 7 : 0);
`;

/** How a stand-in was started. */
interface IStart {
    /** The program and its arguments. */
    readonly words: readonly string[];
    /** The folder it ran in. */
    readonly cwd: string;
    /** The package that npm tells `npx` to look in. */
    readonly npxPackage?: string;
}

let dir = '';
let programs = '';
beforeEach(async () => {
    // Characters that a shell would interpret, in a name that Windows accepts too.
    dir = await realpath(await mkdtemp(path.join(tmpdir(), "pb install & it's %PATH% ")));
    programs = path.join(dir, 'programs');
    await mkdir(programs);
    await writeFile(path.join(programs, 'stand-in.cjs'), STAND_IN);
    for (const name of PROGRAMS) {
        const script = path.join(programs, name);
        await writeFile(
            script,
            `#!/bin/sh\nexec node "$(dirname "$0")/stand-in.cjs" ${name} "$@"\n`,
        );
        await chmod(script, 0o755);
        await writeFile(`${script}.cmd`, `@node "%~dp0stand-in.cjs" ${name} %*\r\n`);
    }
});
afterEach(async () => {
    await removeFolder(dir);
});

/** Runs the command line under Node, as users do, with the stand-ins first on the `PATH`. */
const run = async (args: readonly string[], fails = '') => {
    const kept = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');
    const proc = Bun.spawn(['node', CLI, ...args], {
        cwd: dir,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
            ...Object.fromEntries(kept),
            PATH: [programs, process.env['PATH']].join(path.delimiter),
            STAND_IN_LOG: path.join(dir, 'starts.log'),
            STAND_IN_FAILS: fails,
            // What `npx -p pw-booty-strap ...` passes on.
            npm_config_package: 'pw-booty-strap',
        },
    });
    const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
    ]);
    return { stdout, stderr, code };
};

/** Reads how the stand-ins were started, in order. */
const starts = async (): Promise<readonly IStart[]> => {
    const log = await readFile(path.join(dir, 'starts.log'), 'utf8').catch(() => '');
    return log
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line) as IStart);
};

/** Reads the commands that ran, without those that only install this checkout. */
const ran = async (): Promise<readonly string[]> =>
    (await starts())
        .map(({ words }) => words.join(' '))
        .filter((text) => !/^npm (?:pack|pkg) /u.test(text));

/** Reads the steps under a heading of the output. */
const stepsUnder = (heading: string, stdout: string): readonly string[] =>
    (stdout.split(`${heading}\n`)[1]?.split('\n\n')[0] ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '' && !line.startsWith('cd '));

describe('a new project with --install', () => {
    test.each([
        ['npm', 'npm install', 'npx'],
        ['pnpm', 'pnpm install', 'pnpm exec'],
        ['yarn', 'yarn install', 'yarn'],
        ['bun', 'bun install', 'bunx'],
    ])('installs and generates with %s, and leaves the tests', async (manager, install, exec) => {
        const { stdout, code } = await run([
            'my tests',
            '--install',
            '--pom',
            '--api',
            ...['-p', manager, '-b', 'chromium,firefox'],
        ]);
        expect(code).toBe(0);
        expect(await ran()).toEqual([
            install,
            `${exec} playwright install chromium firefox`,
            `${manager} run generate`,
        ]);
        expect(stepsUnder('Next steps:', stdout)).toEqual([`${manager} run test`]);
        for (const { cwd, npxPackage } of await starts()) {
            expect(cwd).toBe(path.join(dir, 'my tests'));
            expect(npxPackage).toBeUndefined();
        }
    });

    test('has nothing to generate without a layer', async () => {
        await run(['plain', '--install', '-p', 'npm']);
        expect(await ran()).toEqual(['npm install', 'npx playwright install chromium']);
    });

    test('hands the folder of this checkout over as it is', async () => {
        await run(['plain', '--install', '--auth', '-p', 'npm']);
        const pack = (await starts()).find(({ words }) => words[1] === 'pack');
        expect(pack?.words[2]).toBe(path.resolve(REPO));
    });

    test('stops at the first step that fails, and prints what is left', async () => {
        const { stdout, stderr, code } = await run(
            ['app', '--install', '--pom', '-p', 'npm'],
            'playwright install',
        );
        expect(code).toBe(1);
        expect(await ran()).toEqual(['npm install', 'npx playwright install chromium']);
        expect(stepsUnder('Next steps:', stdout)).toEqual([
            'npx playwright install chromium',
            'npm run ui:generate',
            'npm run test',
        ]);
        expect(stderr).toContain('Failed with exit code 7: npx playwright install chromium\n');
        expect(stderr).toContain('Your files are in place.');
        expect(await readdir(path.join(dir, 'app'))).toContain('playwright.config.ts');
    });

    test('runs nothing unless it is asked to, or with --dry-run', async () => {
        await run(['app', '-p', 'npm']);
        const { stdout } = await run(['other', '--install', '--dry-run', '-p', 'npm']);
        expect(await starts()).toEqual([]);
        expect(await readdir(dir)).not.toContain('other');
        const steps = stepsUnder('Would run:', stdout);
        expect(steps[0]).toStartWith('npm pack ');
        expect(steps.slice(-2)).toEqual(['npm install', 'npx playwright install chromium']);
    });

    test('runs nothing when a file is in the way', async () => {
        await run(['app', '-p', 'npm']);
        expect((await run(['app', '--install', '-p', 'npm'])).code).toBe(2);
        expect(await starts()).toEqual([]);
    });
});

describe('add with --install', () => {
    /** Makes a project whose `package.json` lists some packages. */
    const project = async (devDependencies: Readonly<Record<string, string>>): Promise<void> => {
        await mkdir(path.join(dir, 'shop'));
        await writeFile(
            path.join(dir, 'shop', 'package.json'),
            JSON.stringify({ devDependencies }),
        );
    };

    test('installs the packages only, with their ranges as they are', async () => {
        await project({ '@playwright/test': '^1.66.0' });
        const { stdout, code } = await run(['add', 'api', 'shop', '--install', '-p', 'npm']);
        expect(code).toBe(0);
        const [install, ...rest] = (await starts()).filter(({ words }) => words[1] === 'install');
        expect(rest).toEqual([]);
        expect(install?.words).toContain('zod@^4.0.0');
        expect(install?.cwd).toBe(path.join(dir, 'shop'));
        // The config and the scripts still have to be changed by hand.
        expect(stdout).toContain('Add to "scripts" in package.json');
        expect(stepsUnder('Then run:', stdout)).toEqual(['npm run api:generate']);
    });

    test('still says what to change when a step fails', async () => {
        await project({});
        const { stdout, stderr, code } = await run(
            ['add', 'pom', 'shop', '--install', '-p', 'npm'],
            'npm install',
        );
        expect(code).toBe(1);
        expect(stdout).toContain('Add to "scripts" in package.json');
        const [first, ...others] = stepsUnder('Then run:', stdout);
        expect(first).toStartWith('npm install --save-dev');
        expect(others).toEqual(['npm run ui:generate']);
        expect(stderr).toContain('Failed with exit code 7: npm install --save-dev');
    });

    test('changes no version that the project chose, and then writes nothing', async () => {
        await project({ zod: '^3.23.0' });
        const { stderr, code } = await run(['add', 'api', 'shop', '--install']);
        expect(code).toBe(2);
        expect(stderr).toContain('  zod ^3.23.0 (needs ^4.0.0)');
        expect(await starts()).toEqual([]);
        expect(await readdir(path.join(dir, 'shop'))).toEqual(['package.json']);
    });

    test('says with --dry-run what it would install', async () => {
        await project({});
        const { stdout } = await run(['add', 'auth', 'shop', '--install', '--dry-run']);
        expect(stepsUnder('Would run:', stdout).at(-1)).toContain('@playwright/test@');
        expect(await starts()).toEqual([]);
        expect(await readdir(path.join(dir, 'shop'))).toEqual(['package.json']);
    });
});

describe('runCommands', () => {
    const commands: readonly TCommand[] = [['one'], ['two', 'zod@^4.0.0'], ['three']];

    test('gives the commands that are left', async () => {
        const seen: string[] = [];
        const progress = await runCommands(commands, dir, async ([program = '']) => {
            seen.push(program);
            return Promise.resolve(program === 'two' ? 3 : 0);
        });
        expect(seen).toEqual(['one', 'two']);
        expect(progress.left).toEqual(commands.slice(1));
        expect(progress.problem).toBe('Failed with exit code 3: two "zod@^4.0.0"');
    });

    test('runs a real program, and notices one that is missing', async () => {
        const works = ['node', '-e', "require('fs').writeFileSync('a b.txt', '')"];
        const missing = ['no-such-program-here'];
        const progress = await runCommands([works, missing], dir);
        expect(await readdir(dir)).toContain('a b.txt');
        expect(progress.left).toEqual([missing]);
        expect(progress.problem).toContain('no-such-program-here');
    });
});

test('cmd gets every special character as text', () => {
    expect(windowsArguments(['npm', 'pack', String.raw`C:\R&D (100%)\it`, 'zod@^4.0.0'])).toEqual([
        '/d',
        '/s',
        '/c',
        String.raw`"npm ^"pack^" ^"C:\R^&D^ ^(100^%^)\it^" ^"zod@^^4.0.0^""`,
    ]);
});

describe('what is printed', () => {
    test('a preview lists the commands, or says that there are none', () => {
        const info = spyOn(LOGGER, 'info').mockReturnValue();
        try {
            previewCommands([['npm', 'install', 'zod@^4.0.0']]);
            previewCommands([]);
            expect(info.mock.calls).toEqual([
                ['\nWould run:\n  npm install "zod@^4.0.0"'],
                ['\nNothing to install.'],
            ]);
        } finally {
            info.mockRestore();
        }
    });

    test('a problem gives exit code 1, and none gives 0', () => {
        const error = spyOn(LOGGER, 'error').mockReturnValue();
        try {
            expect(reportProblem(undefined)).toBe(0);
            expect(error).not.toHaveBeenCalled();
            expect(reportProblem('Failed with exit code 7: npm install')).toBe(1);
            expect(error.mock.calls[0]?.[0]).toContain('exit code 7: npm install\nYour files');
        } finally {
            error.mockRestore();
        }
    });

    test('a program that cannot start is a problem, with the reason', async () => {
        const progress = await runCommands([['npm', 'install']], dir, async () =>
            Promise.reject(new Error('spawn npm ENOENT')),
        );
        expect(progress.left).toHaveLength(1);
        expect(progress.problem).toContain('spawn npm ENOENT. Is npm installed?');
    });
});
