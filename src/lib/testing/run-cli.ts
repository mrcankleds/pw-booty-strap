// Runs the command line of this package from its source, as a process of its own.

import path from 'node:path';

/** The entry point of the command line. */
const CLI = path.join(import.meta.dir, '..', '..', 'cli.ts');

/** What the command line printed, and how it ended. */
export interface ICliRun {
    /** Its normal output. */
    readonly stdout: string;
    /** Its errors and warnings. */
    readonly stderr: string;
    /** Its exit code. */
    readonly code: number;
}

/** Where and how to run the command line. */
interface ICliOptions {
    /** What runs it: Bun, which starts sooner, or Node, as for users. */
    readonly runtime?: 'bun' | 'node';
    /** The folder to run it in. */
    readonly cwd?: string;
    /** All of its environment variables. */
    readonly env?: Readonly<Record<string, string | undefined>>;
    /** The entry point of a copy of this package. */
    readonly cli?: string;
}

/**
 * Runs the command line and collects its output.
 *
 * @param args - The arguments of the command line.
 * @param options - By default Bun, the current folder and environment, and the source of this package.
 * @returns The output and the exit code.
 *
 * @internal
 */
export async function runCli(args: readonly string[], options: ICliOptions = {}): Promise<ICliRun> {
    const { runtime = 'bun', cwd = process.cwd(), env = process.env, cli = CLI } = options;
    const run = Bun.spawn([runtime, cli, ...args], { cwd, env, stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr, code] = await Promise.all([
        new Response(run.stdout).text(),
        new Response(run.stderr).text(),
        run.exited,
    ]);
    return { stdout, stderr, code };
}
