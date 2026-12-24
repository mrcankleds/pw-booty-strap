import { describe, expect, test } from 'bun:test';
import path from 'node:path';

/**
 * Whether every consumer has a module: Playwright is the only peer that all of them install.
 *
 * @param name - The name it is imported by.
 * @returns Whether it is always there.
 */
function isAlwaysInstalled(name: string): boolean {
    return name.startsWith('node:') || name === '@playwright/test';
}

/**
 * Follows the runtime imports of a source file.
 *
 * @remarks
 * Type-only imports are left out, because they are gone from the published JavaScript. So are
 * `import()` calls, which only load when they are reached.
 *
 * @param entry - The file to start from.
 * @returns Each package that loading the file would need, with the file that imports it.
 */
async function optionalPackagesLoadedBy(entry: string): Promise<readonly string[]> {
    const transpiler = new Bun.Transpiler({ loader: 'ts' });
    const packages = new Set<string>();
    const files = new Set([entry]);
    // A set also visits the files that are added while it is being read.
    for (const file of files) {
        const source = await Bun.file(file).text();
        // The scanner does not accept the `#!` line of the CLI.
        const imports = transpiler.scanImports(source.replace(/^#!.*/u, ''));
        for (const { path: target } of imports.filter(({ kind }) => kind === 'import-statement')) {
            if (target.startsWith('.')) {
                files.add(path.resolve(path.dirname(file), target));
            } else if (!isAlwaysInstalled(target)) {
                packages.add(`${target} (${path.relative(import.meta.dir, file)})`);
            }
        }
    }
    return [...packages];
}

describe('entry points that need no optional package', () => {
    test.each([
        'index.ts',
        'cli.ts',
        'pom/index.ts',
        'auth/index.ts',
        'api/index.ts',
        'api/generate/command.ts',
        'api/clean-up-command.ts',
        'ui/command.ts',
    ])('%s', async (entry) => {
        expect(await optionalPackagesLoadedBy(path.join(import.meta.dir, entry))).toEqual([]);
    });

    test('the check finds the packages of a file that has some', async () => {
        const packages = await optionalPackagesLoadedBy(
            path.join(import.meta.dir, 'api/config.ts'),
        );
        expect(packages).toContain(`zod (${path.join('api', 'config.ts')})`);
    });
});
