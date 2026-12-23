import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Gives the environment for a second Playwright that a test starts. Playwright's own variables would
 * make it think that it is a worker of the first. Only where the browsers are is the same for both.
 *
 * @param variables - Environment variables to add.
 * @returns The environment.
 */
export function childEnvironment(variables: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
    const inherited = Object.entries(process.env).filter(
        ([name]) => !/^(?:TEST_|PLAYWRIGHT_(?!BROWSERS_PATH$)|PW_)/u.test(name),
    );
    return { ...Object.fromEntries(inherited), ...variables };
}

/**
 * Lets Firefox start on every Mac. On some, it stops with "Could not find profile folder" unless it
 * is given another home folder, which must exist. Does nothing on other systems.
 *
 * @remarks
 * This sets the variable for the whole process. Do not pass a copy of the environment as
 * `launchOptions.env` instead: Playwright writes launch options into its JSON report.
 */
export function prepareFirefox(): void {
    if (process.platform === 'darwin' && process.env['CFFIXED_USER_HOME'] === undefined) {
        const home = path.join(tmpdir(), 'pw-booty-strap-firefox-home');
        mkdirSync(home, { recursive: true });
        process.env['CFFIXED_USER_HOME'] = home;
    }
}
