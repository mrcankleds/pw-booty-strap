// Runs test cases in a Playwright of their own, for specs that look at what a run leaves behind.

import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { childEnvironment } from '../../child-environment.ts';

/**
 * Runs `<name>.config.ts` to its end, in one browser.
 *
 * @param name - The name that the config and its cases share.
 * @param browser - The browser of the calling test, which is also the name of its project.
 * @param variables - Environment variables for the run.
 * @returns What it printed. The exit code is left out, because some cases fail on purpose.
 */
export async function runCases(
    name: string,
    browser: string,
    variables: Readonly<Record<string, string>>,
): Promise<string> {
    const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
    const config = join(import.meta.dirname, `${name}.config.ts`);
    return new Promise((done) => {
        execFile(
            process.execPath,
            [cli, 'test', '-c', config, `--project=${browser}`],
            {
                env: childEnvironment(variables),
                maxBuffer: 20_000_000,
            },
            (_error, stdout) => {
                done(stdout);
            },
        );
    });
}
