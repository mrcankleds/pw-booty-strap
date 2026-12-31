// Stands in for Playwright and for `defineConfig` in the tests of commands that start Playwright.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Installs a fake `@playwright/test` in a project, so that a command starts a script instead.
 *
 * @param project - The folder of the project.
 * @param script - What the command line of Playwright does instead, as an ES module.
 *
 * @internal
 */
export async function installFakePlaywright(project: string, script: string): Promise<void> {
    const folder = join(project, 'node_modules/@playwright/test');
    await mkdir(folder, { recursive: true });
    await writeFile(
        join(folder, 'package.json'),
        '{ "type": "module", "exports": { "./cli": "./cli.js" } }',
    );
    await writeFile(join(folder, 'cli.js'), script);
}

/**
 * Writes the text of a config file with settings, without `defineConfig`, which would need the built
 * package.
 *
 * @param key - Where the config keeps the settings: `API_SETTINGS_KEY` or `UI_SETTINGS_KEY`.
 * @param settings - The settings, as JavaScript.
 * @returns The text of an ES module.
 *
 * @internal
 */
export function fakeConfig(key: symbol, settings: string): string {
    const name = JSON.stringify(Symbol.keyFor(key));
    return `export default Object.defineProperty({}, Symbol.for(${name}), { value: ${settings} });`;
}
