// A project that already uses Playwright, for tests of the commands that extend one.

import { beforeEach } from 'bun:test';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runCli, type ICliRun } from './run-cli.ts';
import { temporaryFolder } from './temporary-folder.ts';

/** The files of a CommonJS project that already uses Playwright: no "type" in its package.json. */
export const EXISTING: Readonly<Record<string, string>> = {
    'package.json': '{ "name": "shop", "devDependencies": { "@playwright/test": "^1.70.0" } }\n',
    'playwright.config.js': "module.exports = { testDir: './tests' };\n",
    '.gitignore': 'node_modules/\n',
};

/** The project of the running test. */
interface IExistingProjectHarness {
    /** Its absolute folder, which has a space in its name. */
    readonly dir: string;
    /** Runs the command line in the project. */
    readonly run: (...args: string[]) => Promise<ICliRun>;
    /** Reads every file in the project. */
    readonly snapshot: () => Promise<Record<string, string>>;
}

/**
 * Gives every test of the file a project of its own, with the files of {@link EXISTING}.
 *
 * @returns The project of the running test.
 */
export function useExistingProject(): IExistingProjectHarness {
    let dir = '';
    beforeEach(async () => {
        dir = await temporaryFolder('pb add ');
        for (const [file, content] of Object.entries(EXISTING)) {
            await writeFile(path.join(dir, file), content);
        }
    });
    return {
        get dir() {
            return dir;
        },
        run: async (...args) => runCli(args, { cwd: dir }),
        snapshot: async () => {
            const entries = await readdir(dir, { recursive: true, withFileTypes: true });
            const files = entries.filter((entry) => entry.isFile());
            return Object.fromEntries(
                await Promise.all(
                    files.map(async (entry) => {
                        const file = path.join(entry.parentPath, entry.name);
                        return [path.relative(dir, file), await readFile(file, 'utf8')] as const;
                    }),
                ),
            );
        },
    };
}
