/**
 * Writes the CI jobs to run as outputs of the `plan` job in `.github/workflows/ci.yml`, which the
 * later jobs read. The rules are in `ci-rules.ts`. `BASE_SHA` and `HEAD_SHA` are the two ends of a
 * pull request; without them, every job runs. Run: bun tests/ci-plan.ts
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { planJobs } from './ci-rules.ts';

/** Runs Git and returns what it printed. */
function git(...args: readonly string[]): string {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** Lists the files that differ between two commits' common ancestor and the second one. */
function changedFiles(base: string, head: string): string[] {
    const ancestor = git('merge-base', base, head).trim();
    // A moved file counts under both names, and `-z` keeps unusual names unquoted.
    return git('diff', '--name-only', '--no-renames', '-z', ancestor, head)
        .split('\0')
        .filter((file) => file !== '');
}

const BASE = process.env['BASE_SHA'] ?? '';
const HEAD = process.env['HEAD_SHA'] ?? '';
const PLAN = planJobs(
    BASE !== '' && HEAD !== '' ? changedFiles(BASE, HEAD) : undefined,
    process.env['HEAD_REF'],
);
const LINES = Object.entries(PLAN).map(([name, value]) => `${name}=${JSON.stringify(value)}\n`);
process.stdout.write(LINES.join(''));
const OUTPUT = process.env['GITHUB_OUTPUT'];
if (OUTPUT !== undefined) {
    appendFileSync(OUTPUT, LINES.join(''));
}
