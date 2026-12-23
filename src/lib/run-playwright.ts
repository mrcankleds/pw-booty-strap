import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

/** How a command runs Playwright. */
interface IPlaywrightRun {
    /** The Playwright config, relative to the project root unless absolute. */
    readonly configFile: string;
    /** The project root. */
    readonly cwd: string;
    /** The environment variables that tell `defineConfig` what to run. */
    readonly env: Readonly<Record<string, string>>;
    /** Whether to keep what Playwright prints instead of showing it. Defaults to `false`. */
    readonly isQuiet?: boolean;
}

/**
 * Runs the project's own Playwright, for the commands that need the project's files loaded the way
 * its tests load them.
 *
 * @param run - What to run.
 * @returns Playwright's exit code, and what it printed when that was kept.
 * @throws An `Error` when Playwright is not installed.
 *
 * @internal
 */
export async function runPlaywright(
    run: IPlaywrightRun,
): Promise<{ readonly code: number; readonly output: string }> {
    const { configFile, cwd, env, isQuiet = false } = run;
    const cli = createRequire(join(cwd, 'package.json')).resolve('@playwright/test/cli');
    // Playwright needs Node, also when Bun runs this command.
    const runtime = 'bun' in process.versions ? 'node' : process.execPath;
    const child = spawn(runtime, [cli, 'test', '--config', configFile], {
        cwd,
        stdio: isQuiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
        env: { ...process.env, ...env },
    });
    const printed: Buffer[] = [];
    for (const stream of [child.stdout, child.stderr]) {
        stream?.on('data', (chunk: Buffer) => printed.push(chunk));
    }
    return new Promise((done, fail) => {
        child.once('error', fail);
        // `close` comes after the last output, unlike `exit`.
        child.once('close', (code) => {
            done({ code: code ?? 1, output: Buffer.concat(printed).toString('utf8') });
        });
    });
}
