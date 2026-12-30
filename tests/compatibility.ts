/**
 * Compatibility checks: the evidence for the support table in `docs/stability.md`.
 *
 * - `minimum`: the built package passes every browser suite on the lowest Zod and axe, and the
 *   lowest Playwright that can install its browsers with the Node on `PATH`.
 * - A package manager: the CLI's printed steps work, against a registry without this package.
 * - `browsers`: a starter configured for all three browsers passes in each.
 *
 * Needs `dist/`, the API fixture and network access, so run it through `bun run compat [case...]`.
 * Package managers are installed into a temporary folder, never globally. Browsers that are
 * already installed are reused; missing ones are only downloaded on CI (see `ensureBrowsers`).
 */
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { TPackageManager } from '../src/scaffold/options.ts';
import { prepareFirefox } from './child-environment.ts';
import {
    capture,
    commandIn,
    run,
    scaffold,
    shellCommand,
    startGuardRegistry,
    type TEnvironment,
    type TPlace,
} from './smoke.ts';
import { removeFolder } from '../src/lib/testing/remove-folder.ts';

/** A package manager to test. Without a `tool`, the one on `PATH` is used. */
interface IManager {
    readonly manager: TPackageManager;
    readonly tool?: string;
}

/** The package managers of the support table, by case name. */
const MANAGERS: Readonly<Record<string, IManager>> = {
    npm: { manager: 'npm' },
    'pnpm-10': { manager: 'pnpm', tool: 'pnpm@10.34.10' },
    'pnpm-12': { manager: 'pnpm', tool: 'pnpm@12.30.1' },
    'yarn-1': { manager: 'yarn', tool: 'yarn@1.22.22' },
    'yarn-4': { manager: 'yarn', tool: '@yarnpkg/cli-dist@4.19.0' },
    bun: { manager: 'bun' },
};

const REPO_DIR = path.resolve(import.meta.dir, '..');
/** The longest a CI browser download may take before the step is killed and fails. */
const BROWSER_INSTALL_TIMEOUT_MS = 10 * 60 * 1000;
const NPM_QUIET = ['--no-audit', '--no-fund'];

/** Returns the lowest version that a peer range of this package allows. */
async function lowestPeer(name: string): Promise<string> {
    const manifest: unknown = await Bun.file(path.join(REPO_DIR, 'package.json')).json();
    if (typeof manifest === 'object' && manifest !== null && 'peerDependencies' in manifest) {
        for (const [peer, range] of Object.entries(manifest.peerDependencies ?? {})) {
            const lowest = /\d+(?:\.\d+){0,2}/u.exec(String(range))?.[0];
            if (peer === name && lowest !== undefined) {
                return [...lowest.split('.'), '0', '0'].slice(0, 3).join('.');
            }
        }
    }
    throw new Error(`package.json has no versioned "${name}" peer`);
}

/** From this Node on, the browser installer of older Playwright versions never finishes. */
const NODE_WITH_NEWER_FLOOR = 26;
const NEWER_PLAYWRIGHT_FLOOR = '1.60.0';

/** Returns the lowest supported Playwright that can install its browsers with this Node. */
async function lowestPlaywright(dir: string): Promise<string> {
    const node = await capture(dir, 'node', '-p', 'process.versions.node');
    return Number.parseInt(node, 10) >= NODE_WITH_NEWER_FLOOR
        ? NEWER_PLAYWRIGHT_FLOOR
        : lowestPeer('@playwright/test');
}

/** The browser folders Playwright needs for each name accepted by `playwright install`. */
const BROWSER_FOLDERS: Readonly<Record<string, readonly string[]>> = {
    chromium: ['chromium', 'chromium-headless-shell'],
    firefox: ['firefox'],
    webkit: ['webkit'],
};

/** The part of Playwright's `browsers.json` used here: the revision each browser build is pinned to. */
const BROWSERS_MANIFEST = z.object({
    browsers: z.array(
        z.object({
            name: z.string(),
            revision: z.string(),
            revisionOverrides: z.record(z.string(), z.string()).optional(),
        }),
    ),
});

/** Returns where Playwright keeps downloaded browsers, following its own lookup rules. */
function browsersCache(playwrightCore: string): string {
    const custom = process.env['PLAYWRIGHT_BROWSERS_PATH'];
    if (custom === '0') {
        return path.join(playwrightCore, '.local-browsers');
    }
    if (custom !== undefined && custom !== '') {
        return path.resolve(custom);
    }
    if (process.platform === 'darwin') {
        return path.join(homedir(), 'Library', 'Caches', 'ms-playwright');
    }
    if (process.platform === 'win32') {
        return path.join(process.env['LOCALAPPDATA'] ?? homedir(), 'ms-playwright');
    }
    return path.join(
        process.env['XDG_CACHE_HOME'] ?? path.join(homedir(), '.cache'),
        'ms-playwright',
    );
}

/** Returns the folder of the `playwright-core` that the project's own Playwright Test uses. */
function playwrightCoreOf(projectDir: string): string {
    const fromProject = createRequire(path.join(projectDir, 'package.json'));
    const fromTest = createRequire(fromProject.resolve('@playwright/test/package.json'));
    const fromPlaywright = createRequire(fromTest.resolve('playwright/package.json'));
    return path.dirname(fromPlaywright.resolve('playwright-core/package.json'));
}

/**
 * Lists the browser folders that the project's own Playwright needs but are not fully installed.
 * Reads the project's `playwright-core/browsers.json`, so it checks the exact revisions the
 * project will launch, and never downloads anything.
 */
async function missingBrowsers(projectDir: string, browsers: readonly string[]): Promise<string[]> {
    const core = playwrightCoreOf(projectDir);
    const manifest = path.join(core, 'browsers.json');
    const builds = BROWSERS_MANIFEST.parse(JSON.parse(await readFile(manifest, 'utf8'))).browsers;
    const cache = browsersCache(core);
    const missing: string[] = [];
    for (const name of browsers.flatMap((browser) => BROWSER_FOLDERS[browser] ?? [browser])) {
        const build = builds.find((entry) => entry.name === name);
        if (build === undefined) {
            throw new Error(`Playwright's browsers.json has no "${name}" build`);
        }
        const revisions = [build.revision, ...Object.values(build.revisionOverrides ?? {})];
        const folders = revisions.map((revision) =>
            path.join(cache, `${name.replaceAll('-', '_')}-${revision}`),
        );
        const installed = await Promise.all(
            folders.map(async (folder) =>
                Bun.file(path.join(folder, 'INSTALLATION_COMPLETE')).exists(),
            ),
        );
        if (!installed.includes(true)) {
            missing.push(folders[0] ?? name);
        }
    }
    return missing;
}

/**
 * Makes sure the project's browsers are present without downloading them locally. Installed
 * browsers are used as they are. On CI (`CI` set) missing ones are installed by `install`,
 * which is killed and fails if it exceeds the timeout; elsewhere the run stops and names the
 * command to run, because browsers are installed by hand outside CI.
 */
async function ensureBrowsers(
    projectDir: string,
    browsers: readonly string[],
    install: { readonly place: TPlace; readonly command: readonly string[] },
): Promise<void> {
    const missing = await missingBrowsers(projectDir, browsers);
    if (missing.length === 0) {
        process.stdout.write(`\nbrowsers already installed: ${browsers.join(', ')}\n`);
        return;
    }
    const label = `npx playwright install ${browsers.join(' ')}`;
    if (process.env['CI'] === undefined) {
        // The project folder is temporary, so the command names the version and works anywhere.
        const { version } = z
            .object({ version: z.string() })
            .parse(
                JSON.parse(
                    await readFile(path.join(playwrightCoreOf(projectDir), 'package.json'), 'utf8'),
                ),
            );
        throw new Error(
            `Browsers missing for Playwright ${version}:\n  ${missing.join('\n  ')}\nInstall them with \`npx playwright@${version} install ${browsers.join(' ')}\`, then rerun.`,
        );
    }
    process.stdout.write(`\n$ ${install.command.join(' ')}\n`);
    const proc = Bun.spawn({
        ...commandIn(install.place, install.command),
        stdout: 'inherit',
        stderr: 'inherit',
        timeout: BROWSER_INSTALL_TIMEOUT_MS,
        killSignal: 'SIGKILL',
    });
    const code = await proc.exited;
    // Not `proc.killed`: Bun sets that for every process that has ended, even a successful one.
    if (proc.signalCode !== null) {
        throw new Error(
            `Step "${label}" timed out after ${String(BROWSER_INSTALL_TIMEOUT_MS / 1000)} s and was killed.`,
        );
    }
    if (code !== 0) {
        throw new Error(`Step "${label}" exited with ${String(code)}`);
    }
}

/**
 * Runs the CLI's printed steps, swapping its `playwright install` step for {@link ensureBrowsers}
 * so browsers that are already installed are not downloaded again.
 */
async function runSteps(projectDir: string, steps: string, env: TEnvironment): Promise<void> {
    const place = { cwd: REPO_DIR, env };
    const lines = steps.split('\n');
    const index = lines.findIndex((line) => line.includes(' playwright install '));
    const installLine = lines[index];
    const cdLine = lines[0];
    if (installLine === undefined || cdLine?.startsWith('cd ') !== true) {
        throw new Error(`The printed steps have no "cd" and "playwright install" lines:\n${steps}`);
    }
    const browsers = installLine.split(' playwright install ')[1]?.split(' ') ?? [];
    await run(place, ...shellCommand(lines.slice(0, index).join('\n')));
    await ensureBrowsers(projectDir, browsers, {
        place,
        command: shellCommand(`${cdLine}\n${installLine}`),
    });
    await run(place, ...shellCommand([cdLine, ...lines.slice(index + 1)].join('\n')));
}

/**
 * Adds every helper in a `testing/` folder of `src/` to a copy of `dist/`, for the specs that import
 * one. They are test support, so the build leaves them out.
 */
async function addTestHelpers(dist: string): Promise<void> {
    const source = path.join(REPO_DIR, 'src');
    const transpiler = new Bun.Transpiler({ loader: 'ts', target: 'node' });
    for (const file of await readdir(source, { recursive: true })) {
        const isHelper = path.basename(path.dirname(file)) === 'testing' && file.endsWith('.ts');
        if (!isHelper || file.endsWith('.test.ts')) {
            continue;
        }
        const code = transpiler.transformSync(await readFile(path.join(source, file), 'utf8'));
        const output = path.join(dist, file.replace(/\.ts$/u, '.js'));
        await mkdir(path.dirname(output), { recursive: true });
        // The build has JavaScript only, so the helper's own imports need its file names.
        await writeFile(output, code.replace(/(from\s*["']\.[^"']*)\.ts(?=["'])/gu, '$1.js'));
    }
}

/** Generates the client and tests of a GraphQL API with the lowest `graphql`, and lists the tests. */
async function checkMinimumGraphql(dir: string): Promise<void> {
    const manifest = z
        .object({ peerDependencies: z.record(z.string(), z.string()) })
        .parse(await Bun.file(path.join(REPO_DIR, 'package.json')).json());
    const generators = Object.entries(manifest.peerDependencies)
        .filter(([name]) => name.startsWith('@hey-api/'))
        .map(([name, version]) => `${name}@${version}`);
    const packages = [`graphql@${await lowestPeer('graphql')}`, ...generators];
    await run(dir, 'npm', 'install', ...NPM_QUIET, ...packages);
    // The command reads the versions that it needs from the package's own manifest.
    await cp(path.join(REPO_DIR, 'package.json'), path.join(dir, 'package.json'));
    const config = 'graphql.config.ts';
    await writeFile(
        path.join(dir, config),
        `import { defineConfig } from 'pw-booty-strap';
export default defineConfig({
    testDir: './graphql',
    api: {
        library: { schema: 'tests/api/fixtures/library.graphql', baseUrl: 'http://localhost:1' },
    },
    apiOptions: { output: 'graphql/api', cleanUp: true, generateTests: true },
});
`,
    );
    await run(dir, 'node', 'dist/cli.js', 'generate-api', '--config', config);
    await run(dir, 'npx', 'playwright', 'test', '-c', config, '--list', '--reporter=dot');
}

/**
 * Runs the Playwright suites against `dist/` on the lowest peers. The source is not used: old
 * Playwright cannot load its TypeScript, and consumers only ever receive the JavaScript.
 */
async function checkMinimum(workDir: string): Promise<void> {
    const dir = path.join(workDir, 'minimum');
    await mkdir(dir);
    await cp(path.join(REPO_DIR, 'dist'), path.join(dir, 'dist'), { recursive: true });
    await cp(path.join(REPO_DIR, 'tests'), path.join(dir, 'tests'), { recursive: true });
    // With TMPDIR inside the checkout, Playwright would inherit its source aliases and peers.
    await writeFile(path.join(dir, 'tsconfig.json'), '{}\n');

    await addTestHelpers(path.join(dir, 'dist'));
    for (const file of await readdir(path.join(dir, 'tests'), { recursive: true })) {
        if (file.endsWith('.ts') && !file.includes('.generated')) {
            const spec = path.join(dir, 'tests', file);
            const text = await readFile(spec, 'utf8');
            await writeFile(
                spec,
                text.replace(/((?:\.\.\/)+)src\/([\w./-]+)\.ts/gu, '$1dist/$2.js'),
            );
        }
    }

    // The generated fixture imports the package by name, which resolves through these exports.
    const manifest: unknown = await Bun.file(path.join(REPO_DIR, 'package.json')).json();
    if (typeof manifest !== 'object' || manifest === null || !('exports' in manifest)) {
        throw new Error('package.json has no exports');
    }
    await writeFile(
        path.join(dir, 'package.json'),
        JSON.stringify({
            name: 'pw-booty-strap',
            private: true,
            type: 'module',
            exports: manifest.exports,
        }),
    );
    const peers = [`@playwright/test@${await lowestPlaywright(dir)}`];
    for (const name of ['zod', '@axe-core/playwright', 'lighthouse']) {
        peers.push(`${name}@${await lowestPeer(name)}`);
    }
    await run(dir, 'npm', 'install', ...NPM_QUIET, ...peers);
    await ensureBrowsers(dir, ['chromium'], {
        place: dir,
        command: ['npx', 'playwright', 'install', 'chromium'],
    });
    await checkMinimumGraphql(dir);
    for (const suite of ['tests/pom', 'tests/api', 'tests/auth']) {
        await run(
            dir,
            'npx',
            'playwright',
            'test',
            '-c',
            `${suite}/playwright.config.ts`,
            '--project=chromium',
            '--reporter=dot',
            '--workers=2',
        );
    }
}

/**
 * Follows the CLI's printed steps with one package manager: without the toolkit, with it but not the
 * API generator, and with everything. On CI, `--install` runs those of the second project, because it
 * may download a browser.
 */
async function checkManager(workDir: string, name: string, entry: IManager): Promise<void> {
    let searchPath = process.env['PATH'] ?? '';
    if (entry.tool !== undefined) {
        const tools = path.join(workDir, `tool-${name}`);
        await mkdir(tools);
        await run(tools, 'npm', 'install', '--prefix', '.', ...NPM_QUIET, entry.tool);
        searchPath = [path.join(tools, 'node_modules', '.bin'), searchPath].join(path.delimiter);
    }
    const registry = startGuardRegistry();
    try {
        for (const flags of [[], ['--pom'], ['--pom', '--api', '--auth', '--lint']]) {
            const dir = path.join(workDir, `${name} project ${String(flags.length)}`);
            const env = { ...registry.env, PATH: searchPath };
            const place = { cwd: REPO_DIR, env };
            const isInstalling = process.env['CI'] !== undefined && flags.length === 1;
            const steps = await scaffold(
                place,
                dir,
                '--package-manager',
                entry.manager,
                ...flags,
                ...(isInstalling ? ['--install'] : []),
            );
            await (isInstalling ? run(place, ...shellCommand(steps)) : runSteps(dir, steps, env));
            await run({ cwd: dir, env }, ...shellCommand(`${entry.manager} run typecheck`));
            if (flags.includes('--lint')) {
                await run({ cwd: dir, env }, ...shellCommand(`${entry.manager} run lint`));
            }
            // The generator is an optional peer, which no package manager may install unasked.
            const hasGenerator = existsSync(path.join(dir, 'node_modules', '@hey-api'));
            if (hasGenerator !== flags.includes('--api')) {
                throw new Error(
                    `${name} ${hasGenerator ? 'installed' : 'left out'} the generator for: ${flags.join(' ')}`,
                );
            }
        }
        registry.assertUnused();
    } finally {
        await registry.stop();
    }
}

/** Follows the CLI's printed steps for a starter that uses every browser. */
async function checkBrowsers(workDir: string): Promise<void> {
    prepareFirefox();
    const dir = path.join(workDir, 'browsers project');
    const steps = await scaffold(
        REPO_DIR,
        dir,
        '--package-manager',
        'npm',
        '--pom',
        '--browsers',
        'chromium,firefox,webkit',
    );
    await runSteps(dir, steps, { PLAYWRIGHT_HTML_OPEN: 'never' });
}

const CASES = new Map<string, (workDir: string) => Promise<void>>([
    ['minimum', checkMinimum],
    ...Object.entries(MANAGERS).map(
        ([name, entry]) =>
            [name, async (workDir: string) => checkManager(workDir, name, entry)] as const,
    ),
    ['browsers', checkBrowsers],
]);

const REQUESTED = process.argv.slice(2);
const SELECTED = (REQUESTED.length === 0 ? [...CASES.keys()] : REQUESTED).map((name) => {
    const check = CASES.get(name);
    if (check === undefined) {
        throw new Error(`Unknown case "${name}". Choose from: ${[...CASES.keys()].join(', ')}`);
    }
    return { name, check };
});
const WORK_DIR = await mkdtemp(path.join(tmpdir(), 'pw bootstrap compat-'));
const RESULTS: string[] = [];
try {
    // A failed case does not stop the others, so that one run shows everything that differs.
    for (const { name, check } of SELECTED) {
        const start = performance.now();
        let result = 'passed';
        try {
            await check(WORK_DIR);
        } catch (error) {
            process.stderr.write(`${Bun.inspect(error)}\n`);
            result = 'FAILED';
            process.exitCode = 1;
        }
        const seconds = ((performance.now() - start) / 1000).toFixed(1);
        RESULTS.push(`compatibility: ${name} ${result} (${seconds} s)`);
        process.stdout.write(`\n${RESULTS.at(-1) ?? ''}\n`);
    }
} finally {
    await removeFolder(WORK_DIR);
}
process.stdout.write(`\n${RESULTS.join('\n')}\n`);
