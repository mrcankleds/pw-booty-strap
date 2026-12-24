import { expect, test } from 'bun:test';

// A name that goes missing or appears by accident breaks users, so each change is made on purpose.
// After such a change, run `bun test src/public-names.test.ts --update-snapshots`.
for (const entry of ['./index.ts', './pom/index.ts', './api/index.ts', './auth/index.ts']) {
    test(`the run-time exports of ${entry}`, async () => {
        const names = Object.keys((await import(entry)) as object).toSorted();
        expect(names).toMatchSnapshot();
    });
}
