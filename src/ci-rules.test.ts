import { describe, expect, test } from 'bun:test';
import { planJobs } from '../tests/ci-rules.ts';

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
        ['shared source', 'src/lib/command.ts'],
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
        expect(suitesFor('tests/pom/elements.spec.ts')).toEqual([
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
        expect(suitesFor('tests/generated-project.ts')).toEqual([
            'Generated projects (Linux)',
            'Generated projects 1/2 (Windows)',
            'Generated projects 2/2 (Windows)',
        ]);
    });

    test('adds up what several files need', () => {
        expect(planFor(['docs/auth.md', 'tests/targets/tabs.spec.ts'])).toEqual({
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
