// A project that already uses Playwright, for tests of the commands that extend one.

import { afterEach, beforeEach } from 'bun:test';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { removeFolder } from './remove-folder.ts';

/** The command line of this package, which Bun runs from its source. */
const CLI = path.join(import.meta.dir, '..', '..', 'cli.ts');

/** The files of a CommonJS project that already uses Playwright: no "type" in its package.json. */
export const EXISTING: Readonly<Record<string, string>> = {
    'package.json': '{ "name": "shop", "devDependencies": { "@playwright/test": "^1.70.0" } }\n',
    'playwright.config.js': "module.exports = { testDir: './tests' };\n",
    '.gitignore': 'node_modules/\n',
};

/** What a command printed, and its exit code. */
interface IOutcome {
    /** Its normal output. */
    readonly stdout: string;
    /** Its errors and warnings. */
    readonly stderr: string;
    /** Its exit code. */
    readonly code: number;
}

/** The project of the running test. */
interface IExistingProjectHarness {
    /** Its absolute folder, which has a space in its name. */
    readonly dir: string;
    /** Runs the command line in the project. */
    readonly run: (...args: string[]) => Promise<IOutcome>;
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
        dir = await mkdtemp(path.join(tmpdir(), 'pb add '));
        for (const [file, content] of Object.entries(EXISTING)) {
            await writeFile(path.join(dir, file), content);
        }
    });
    afterEach(async () => {
        await removeFolder(dir);
    });
    return {
        get dir() {
            return dir;
        },
        run: async (...args) => {
            const proc = Bun.spawn(['bun', CLI, ...args], {
                cwd: dir,
                stdout: 'pipe',
                stderr: 'pipe',
            });
            const [stdout, stderr, code] = await Promise.all([
                new Response(proc.stdout).text(),
                new Response(proc.stderr).text(),
                proc.exited,
            ]);
            return { stdout, stderr, code };
        },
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
