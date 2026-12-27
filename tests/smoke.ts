/**
 * Shared helpers for the local smoke scripts (`consumer-import.ts`, `quick-start.ts`,
 * `generated-project.ts`, `javascript-project.ts` and `compatibility.ts`): spawning commands,
 * packing the package, and following the CLI's own next steps behind a registry that does not have
 * this package. Nothing here publishes or uploads anything.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/** Environment variables to add to the current ones. */
export type TEnvironment = Readonly<Record<string, string>>;

/** Where a command runs: a folder, or a folder with extra environment variables. */
export type TPlace = string | { readonly cwd: string; readonly env: TEnvironment };

/**
 * Replaces `npm` and `npx` on Windows, where they are batch files, with Node running the scripts
 * behind them. `cmd` would otherwise reinterpret characters such as the `^` of a version range.
 */
function withoutBatchFiles(command: readonly string[]): string[] {
    const [name = '', ...args] = command;
    if (process.platform !== 'win32' || (name !== 'npm' && name !== 'npx')) {
        return [...command];
    }
    const found = Bun.which(name);
    if (found === null) {
        throw new Error(`${name} is not on PATH`);
    }
    const script = path.join(path.dirname(found), 'node_modules', 'npm', 'bin', `${name}-cli.js`);
    return ['node', script, ...args];
}

/** Works out the `Bun.spawn` options that run a command in a place, on any operating system. */
export function commandIn(
    place: TPlace,
    command: readonly string[],
): { cmd: string[]; cwd: string; env: Record<string, string | undefined> } {
    const { cwd, env } = typeof place === 'string' ? { cwd: place, env: {} } : place;
    // Windows ignores the case of names, so `Path` must not stay beside a new `PATH`.
    const replaced = new Set(Object.keys(env).map((name) => name.toUpperCase()));
    const kept = Object.entries(process.env).filter(([name]) => !replaced.has(name.toUpperCase()));
    return { cmd: withoutBatchFiles(command), cwd, env: { ...Object.fromEntries(kept), ...env } };
}

/**
 * Returns the command that runs printed steps in the shell that a user of this system would paste
 * them into, stopping at the first step that fails: PowerShell on Windows and `sh` elsewhere.
 */
export function shellCommand(steps: string): string[] {
    if (process.platform !== 'win32') {
        return ['sh', '-ec', steps];
    }
    // PowerShell carries on after a program fails, so each step checks the exit code itself.
    const checked = steps
        .split('\n')
        .filter((step) => step.trim() !== '')
        .map((step) => `${step}; if ($LASTEXITCODE) { exit $LASTEXITCODE }`);
    return [
        Bun.which('pwsh') ?? 'powershell',
        '-NoProfile',
        '-NonInteractive',
        // npm is a script there, and the setting lasts only for this process.
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        ["$ErrorActionPreference = 'Stop'", ...checked].join('; '),
    ];
}

/** Runs a command, streaming its output, and throws on a non-zero exit code. */
export async function run(place: TPlace, ...command: string[]): Promise<void> {
    process.stdout.write(`\n$ ${command.join(' ')}\n`);
    const proc = Bun.spawn({
        ...commandIn(place, command),
        stdout: 'inherit',
        stderr: 'inherit',
    });
    const code = await proc.exited;
    if (code !== 0) {
        throw new Error(`"${command.join(' ')}" exited with ${code}`);
    }
}

/** Runs a command and returns its trimmed stdout, throwing on a non-zero exit code. */
export async function capture(place: TPlace, ...command: string[]): Promise<string> {
    const proc = Bun.spawn({
        ...commandIn(place, command),
        stdout: 'pipe',
        stderr: 'inherit',
    });
    const [output, code] = await Promise.all([proc.stdout.text(), proc.exited]);
    if (code !== 0) {
        throw new Error(`"${command.join(' ')}" exited with ${code}`);
    }
    return output.trim();
}

/** Runs a command, returning its exit code and combined output without throwing. */
export async function attempt(
    place: TPlace,
    ...command: string[]
): Promise<{ code: number; text: string }> {
    const proc = Bun.spawn({ ...commandIn(place, command), stdout: 'pipe', stderr: 'pipe' });
    const [out, err, code] = await Promise.all([
        proc.stdout.text(),
        proc.stderr.text(),
        proc.exited,
    ]);
    return { code, text: `${out}${err}` };
}

/** Packs the repository into a tarball inside `packDir` (created here) and returns its path. */
export async function packRepository(repoDir: string, packDir: string): Promise<string> {
    await mkdir(packDir);
    const packed = await capture(repoDir, 'npm', 'pack', '--pack-destination', packDir, '--silent');
    const name = packed.split('\n').at(-1);
    if (name === undefined || name === '') {
        throw new Error('npm pack did not report a tarball name');
    }
    return path.join(packDir, name);
}

/** Describes an archive as a registry does, so that package managers can find and download it. */
async function publishedAs(archive: string, origin: string): Promise<Response> {
    const manifest = JSON.parse(
        await capture(
            path.dirname(archive),
            'tar',
            '-xzOf',
            path.basename(archive),
            'package/package.json',
        ),
    ) as { readonly name: string; readonly version: string };
    const { name, version } = manifest;
    const integrity = `sha512-${createHash('sha512')
        .update(await readFile(archive))
        .digest('base64')}`;
    const dist = { tarball: `${origin}/${name}/-/${path.basename(archive)}`, integrity };
    return Response.json({
        name,
        'dist-tags': { latest: version },
        versions: { [version]: { ...manifest, dist } },
    });
}

/** A local registry that has every package except this one, or that has it from an archive. */
interface IGuardRegistry {
    /** Settings that point each package manager at the registry. */
    readonly env: TEnvironment;
    /** Throws if anything looked this package up. */
    readonly assertUnused: () => void;
    /** Stops the registry. */
    readonly stop: () => Promise<void>;
}

/**
 * Starts a registry that refuses this package and redirects every other lookup to npm, which
 * proves that a project created from a checkout installs that copy, not a published one.
 *
 * With an archive, it serves that file as this package instead, as npm will once it is published.
 */
export function startGuardRegistry(archive?: string): IGuardRegistry {
    const lookups: string[] = [];
    const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: async (request) => {
            const { pathname } = new URL(request.url);
            // Anything but a read, such as an audit, would send the project's details upstream.
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                return new Response(null, { status: 405 });
            }
            if (/^\/pw-booty-strap(?:\/|$)/u.test(pathname)) {
                lookups.push(pathname);
                if (archive !== undefined) {
                    return pathname.endsWith('.tgz')
                        ? new Response(Bun.file(archive))
                        : publishedAs(archive, new URL(request.url).origin);
                }
                return new Response('{}', { status: 404 });
            }
            return Response.redirect(`https://registry.npmjs.org${pathname}`, 302);
        },
    });
    const origin = `http://127.0.0.1:${String(server.port)}`;
    return {
        env: {
            // A failing starter test would otherwise serve its HTML report and never exit.
            PLAYWRIGHT_HTML_OPEN: 'never',
            npm_config_registry: `${origin}/`,
            npm_config_audit: 'false',
            npm_config_fund: 'false',
            pnpm_config_registry: `${origin}/`,
            BUN_CONFIG_REGISTRY: `${origin}/`,
            YARN_NPM_REGISTRY_SERVER: origin,
            YARN_UNSAFE_HTTP_WHITELIST: '127.0.0.1',
            YARN_ENABLE_TELEMETRY: '0',
            // Berry refuses to write a new project's first lockfile when it detects CI.
            YARN_ENABLE_IMMUTABLE_INSTALLS: 'false',
            // pnpm does the same.
            npm_config_frozen_lockfile: 'false',
            pnpm_config_frozen_lockfile: 'false',
        },
        assertUnused: () => {
            if (lookups.length > 0) {
                throw new Error(`pw-booty-strap was looked up: ${lookups.join(', ')}`);
            }
        },
        stop: async () => server.stop(true),
    };
}

/**
 * Runs the built CLI in the repository and returns the next steps that it printed, as a shell script.
 * With `--install`, the place needs the settings of the guard registry.
 */
export async function scaffold(
    repo: TPlace,
    projectDir: string,
    ...args: string[]
): Promise<string> {
    return nextSteps(await capture(repo, 'node', 'dist/cli.js', projectDir, ...args));
}

/** Returns the next steps in what the CLI printed, as a shell script. */
export function nextSteps(printed: string): string {
    const steps = printed.split('Next steps:\n')[1]?.split('\n\n')[0];
    if (steps === undefined) {
        throw new Error(`The CLI printed no next steps:\n${printed}`);
    }
    return steps
        .split('\n')
        .map((step) => step.trim())
        .join('\n');
}

/** Reads the exact `@playwright/test` version the repository itself is developed against. */
export async function readPlaywrightVersion(repoDir: string): Promise<string> {
    const manifest: unknown = JSON.parse(
        await readFile(path.join(repoDir, 'package.json'), 'utf8'),
    );
    if (typeof manifest === 'object' && manifest !== null && 'devDependencies' in manifest) {
        const deps = manifest.devDependencies;
        if (typeof deps === 'object' && deps !== null && '@playwright/test' in deps) {
            const version = deps['@playwright/test'];
            if (typeof version === 'string' && /^\d+\.\d+\.\d+/u.test(version)) {
                return version;
            }
        }
    }
    throw new Error('package.json devDependencies must pin an exact "@playwright/test" version');
}
