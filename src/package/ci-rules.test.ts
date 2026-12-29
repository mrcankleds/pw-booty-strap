import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { planJobs } from '../../tests/ci-rules.ts';

const REPO_DIR = path.resolve(import.meta.dir, '../..');
const WORKFLOW = readFileSync(path.join(REPO_DIR, '.github/workflows/ci.yml'), 'utf8');
const { scripts: SCRIPTS } = JSON.parse(
    readFileSync(path.join(REPO_DIR, 'package.json'), 'utf8'),
) as {
    readonly scripts: Readonly<Record<string, string>>;
};

const LINUX = 'ubuntu-24.04';
const WINDOWS = 'windows-2025';

const ALL_SUITES = [
    'Page objects (Linux)',
    'Firefox (Linux)',
    'WebKit (Linux)',
    'API and targets (Linux)',
    'Generated projects (Linux)',
    'Page objects (Windows)',
    'API and targets (Windows)',
    'Generated projects 1/2 (Windows)',
    'Generated projects 2/2 (Windows)',
];

/** The plan for some changed files, with the suites by the names that GitHub shows. */
function planFor(files: readonly string[] | undefined, branch?: string) {
    const { suites, ...rest } = planJobs(files, branch);
    return { ...rest, suites: suites.map(({ suite, system }) => `${suite} (${system})`) };
}

const EVERY_JOB = {
    systems: [LINUX, WINDOWS],
    suites: ALL_SUITES,
    docs: true,
    compatibility: true,
};

describe('planJobs', () => {
    test('runs every job when there is no pull request, or it changes nothing', () => {
        expect(planFor(undefined)).toEqual(EVERY_JOB);
        expect(planFor([])).toEqual(EVERY_JOB);
    });

    test.each([
        ['shared source', 'src/lib/process/command.ts'],
        ['page objects, which the API and sign-in code use', 'src/pom/BaseLocator.ts'],
        ['the API code', 'src/api/client/client.ts'],
        ['the sign-in code', 'src/auth/define.ts'],
        ['a test helper in the source', 'src/lib/testing/remove-folder.ts'],
        ['the API fixture', 'tests/api/generate-fixture.ts'],
        ['a schema of the API fixture', 'tests/api/fixtures/awkward-spec.yaml'],
        ['the lockfile', 'bun.lock'],
        ['the manifest', 'package.json'],
        ['a manifest of a tool', 'tools/docs/package.json'],
        ['a workflow', '.github/workflows/ci.yml'],
        ['the setup action', '.github/actions/setup/action.yml'],
        ['these rules', 'tests/ci-rules.ts'],
        ['a file that no rule knows', 'something/new.txt'],
    ])('runs every job for %s', (_kind, file) => {
        expect(planFor([file])).toEqual(EVERY_JOB);
        expect(planFor(['CHANGELOG.md', file])).toEqual(EVERY_JOB);
    });

    test('runs only the static checks and unit tests for a unit test', () => {
        expect(planFor(['src/api/config.test.ts'])).toEqual({
            systems: [LINUX, WINDOWS],
            suites: [],
            docs: false,
            compatibility: false,
        });
    });

    test.each([
        'CONTRIBUTING.md',
        'src/pom/README.md',
        'src/scaffold/README.md',
        '.github/MAINTAINING.md',
        '.github/dependabot.yml',
        'tools/lint/x.mjs',
    ])('checks %s on Linux only, without a suite', (file) => {
        expect(planFor([file])).toEqual({
            systems: [LINUX],
            suites: [],
            docs: false,
            compatibility: false,
        });
    });

    test('builds the site and checks the packed links for a guide', () => {
        expect(planFor(['docs/api-testing.md'])).toEqual({
            systems: [LINUX],
            suites: ['Generated projects (Linux)'],
            docs: true,
            compatibility: false,
        });
    });

    test('leaves out the page objects for the command line and the templates', () => {
        const expected = {
            ...EVERY_JOB,
            suites: ALL_SUITES.filter((name) => !/^(?:Page objects|Firefox|WebKit)/u.test(name)),
        };
        expect(planFor(['src/cli.ts'])).toEqual(expected);
        expect(planFor(['templates/base/playwright.config.ts'])).toEqual(expected);
    });

    test('runs the suites that a spec belongs to', () => {
        const suitesFor = (file: string): string[] => planFor([file]).suites;
        expect(suitesFor('tests/pom/atoms/elements.spec.ts')).toEqual([
            'Page objects (Linux)',
            'Firefox (Linux)',
            'WebKit (Linux)',
            'Page objects (Windows)',
        ]);
        expect(suitesFor('tests/auth/identities.spec.ts')).toEqual([
            'Firefox (Linux)',
            'WebKit (Linux)',
            'API and targets (Linux)',
            'API and targets (Windows)',
        ]);
        expect(suitesFor('tests/api/users.spec.ts')).toEqual([
            'API and targets (Linux)',
            'API and targets (Windows)',
        ]);
        for (const script of ['tests/generated-project.ts', 'tests/javascript-project.ts']) {
            expect(suitesFor(script)).toEqual([
                'Generated projects (Linux)',
                'Generated projects 1/2 (Windows)',
                'Generated projects 2/2 (Windows)',
            ]);
        }
    });

    test('adds up what several files need', () => {
        expect(planFor(['docs/auth.md', 'tests/targets/patterns/tabs.spec.ts'])).toEqual({
            systems: [LINUX, WINDOWS],
            suites: [
                'API and targets (Linux)',
                'Generated projects (Linux)',
                'API and targets (Windows)',
            ],
            docs: true,
            compatibility: false,
        });
    });

    test("runs Dependabot's tooling updates on Linux only, without compatibility", () => {
        expect(planFor(['package.json', 'bun.lock'], 'dependabot/bun/tooling-1234')).toEqual({
            systems: [LINUX],
            suites: ALL_SUITES.filter((name) => name.endsWith('(Linux)')),
            docs: true,
            compatibility: false,
        });
    });
});

describe('ci.yml', () => {
    // GitHub skips a step whose suite has another name, and the job still passes.
    test('has a step for each suite, and no step for a suite that does not exist', () => {
        const planned = planJobs(undefined).suites.map(({ suite }) => suite);
        const inWorkflow = [...WORKFLOW.matchAll(/matrix\.suite == '([^']+)'/gu)].map(
            ([, suite]) => suite,
        );
        expect(new Set(inWorkflow)).toEqual(new Set(planned));
    });

    test('runs every check that `verify` runs', () => {
        const parts = ['check:static', 'check', 'e2e'].flatMap(
            (name) => SCRIPTS[name]?.split(' && ') ?? [],
        );
        expect(parts.length).toBeGreaterThan(10);
        expect(
            [...parts, 'bun run dts:check'].filter(
                (part) => part !== 'bun run check:static' && !WORKFLOW.includes(part),
            ),
        ).toEqual([]);
    });

    // A branch rule needs only this job, so a job or a check that is missing here lets errors through.
    test('"CI passed" waits for every job and checks each result', () => {
        const lines = WORKFLOW.split('\n').filter((line) => !line.trim().startsWith('#'));
        const jobs = lines.slice(lines.indexOf('jobs:')).join('\n');
        const names = [...jobs.matchAll(/^ {4}([\w-]+):$/gmu)].map((match) => String(match[1]));
        const gate = jobs.slice(jobs.indexOf('\n    passed:\n'));
        const needs = /^ {8}needs: \[(.+)\]$/mu.exec(gate)?.[1]?.split(', ');
        expect(needs).toEqual(names.filter((name) => name !== 'passed'));
        for (const check of [
            'if: always()',
            "needs.plan.result != 'success'",
            "needs.static.result != 'success'",
            "needs.unit.result != 'success'",
            "contains(needs.*.result, 'failure')",
            "contains(needs.*.result, 'cancelled')",
            'gh run view "$GITHUB_RUN_ID"',
            'test -z "$unfinished"',
        ]) {
            expect(gate).toContain(check);
        }
    });
});
