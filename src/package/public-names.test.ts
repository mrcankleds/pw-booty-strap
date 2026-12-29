// Every name that users can import, in one place to review. A name that goes missing or appears by
// accident breaks users, so each change is made on purpose. After such a change, run
// `bun test src/package/public-names.test.ts --update-snapshots` and read what changed in the snapshot.

import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript6';
import { compilerOptions } from '../lib/testing/compiler-options.ts';

/** The entry points. */
const ENTRIES = ['index.ts', 'pom/index.ts', 'api/index.ts', 'auth/index.ts'];

/** The path of an entry point, with forward slashes, as the compiler has it on every system. */
const pathOf = (entry: string): string =>
    path.join(import.meta.dir, '..', entry).replaceAll(path.sep, '/');

/** Runs in a process of its own, so that loading every page object does not count towards the coverage. */
const RUNNER = `import(process.argv[1]).then((names) => {
    process.stdout.write(JSON.stringify(Object.keys(names).sort()));
});`;

const PROGRAM = ts.createProgram(ENTRIES.map(pathOf), compilerOptions());

/** Lists the names that an entry point has at run time. */
function runTimeNames(entry: string): unknown {
    const run = spawnSync(process.execPath, ['-e', RUNNER, pathToFileURL(pathOf(entry)).href], {
        encoding: 'utf8',
    });
    expect(run.stderr).toBe('');
    return JSON.parse(run.stdout);
}

/** Lists every name that an entry point exports, types included, in alphabetical order. */
function allNames(entry: string): readonly string[] {
    const checker = PROGRAM.getTypeChecker();
    const file = PROGRAM.getSourceFile(pathOf(entry));
    const module = file && checker.getSymbolAtLocation(file);
    if (module === undefined) {
        throw new Error(`${entry} exports nothing that TypeScript can read.`);
    }
    return checker
        .getExportsOfModule(module)
        .map(({ name }) => name)
        .sort();
}

test.each(ENTRIES)(
    'the public names of %s',
    (entry) => {
        const atRunTime = runTimeNames(entry);
        const names = new Set(Array.isArray(atRunTime) ? atRunTime : []);

        expect({
            atRunTime,
            onlyTypes: allNames(entry).filter((name) => !names.has(name)),
        }).toMatchSnapshot();
    },
    60_000,
);
