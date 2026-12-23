/**
 * Keeps `coverage/` small. Bun leaves the previous report behind as a hidden temporary file on
 * every run, so this deletes all but the newest ones. Runs before `bun run test:coverage`.
 */
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { isMissingPathError } from '../src/lib/missing-path.ts';

const COVERAGE_DIR = path.resolve(import.meta.dirname, '..', 'coverage');
/** How many reports stay after the run that follows, including its own `lcov.info`. */
const KEPT_RUNS = 10;
const OLD_REPORT = /^\.lcov\.info\..+\.tmp$/u;

const NAMES = await readdir(COVERAGE_DIR).catch((error: unknown) => {
    if (isMissingPathError(error)) {
        return [];
    }
    throw error;
});
const REPORTS = await Promise.all(
    NAMES.filter((name) => OLD_REPORT.test(name)).map(async (name) => {
        const file = path.join(COVERAGE_DIR, name);
        return { file, modified: (await stat(file)).mtimeMs };
    }),
);
// The coming run adds two: its own report, and the current `lcov.info` as a temporary file.
const OUTDATED = REPORTS.sort((a, b) => b.modified - a.modified).slice(KEPT_RUNS - 2);
await Promise.all(OUTDATED.map(async ({ file }) => rm(file, { force: true })));
