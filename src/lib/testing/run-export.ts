// Calls one function of a source file under Node, because the tests themselves run under Bun.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { text } from 'node:stream/consumers';

/** Imports the file, calls the function, and passes on what it returns. */
const RUNNER = `const [url, name, values] = process.argv.slice(1);
const result = await (await import(url))[name](...JSON.parse(values));
if (typeof result === 'number') {
    process.exitCode = result;
} else if (result !== undefined) {
    process.stdout.write(JSON.stringify(result));
}`;

/** How a call under Node ended. */
export interface IExportRun {
    /** The exit code, or `null` when a signal ended the process. */
    readonly code: number | null;
    /** What it wrote to `stdout`, with the result when that is not a number. */
    readonly stdout: string;
    /** What it wrote to `stderr`, with the error when the function failed. */
    readonly stderr: string;
}

/**
 * Calls an exported function in a Node process of its own.
 *
 * @remarks
 * A number that the function returns becomes the exit code, as for a command. Any other result is
 * written to `stdout` as JSON. The test can answer requests meanwhile.
 *
 * @param file - The URL of the source file, because Node cannot import an absolute Windows path.
 * @param name - The name of the function.
 * @param values - What to call it with; each must survive `JSON.stringify`.
 * @param cwd - The working directory of the process.
 * @returns The exit code and the output.
 *
 * @internal
 */
export async function runExport(
    file: URL,
    name: string,
    values: readonly unknown[],
    cwd?: string,
): Promise<IExportRun> {
    const child = spawn(
        'node',
        ['--input-type=module', '-e', RUNNER, file.href, name, JSON.stringify(values)],
        { cwd, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const [stdout, stderr] = await Promise.all([
        text(child.stdout),
        text(child.stderr),
        once(child, 'close'),
    ]);
    return { code: child.exitCode, stdout, stderr };
}
