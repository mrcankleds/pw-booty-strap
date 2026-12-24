import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';

/** Runs in a process of its own, so that loading every page object does not count towards the coverage. */
const RUNNER = `import(process.argv[1]).then((names) => {
    process.stdout.write(JSON.stringify(Object.keys(names).sort()));
});`;

// A name that goes missing or appears by accident breaks users, so each change is made on purpose.
// After such a change, run `bun test src/public-names.test.ts --update-snapshots`.
for (const entry of ['./index.ts', './pom/index.ts', './api/index.ts', './auth/index.ts']) {
    test(`the run-time exports of ${entry}`, () => {
        const file = new URL(entry, import.meta.url).href;
        const run = spawnSync(process.execPath, ['-e', RUNNER, file], { encoding: 'utf8' });
        expect(run.stderr).toBe('');
        const names: unknown = JSON.parse(run.stdout);
        expect(names).toMatchSnapshot();
    }, 60_000);
}
