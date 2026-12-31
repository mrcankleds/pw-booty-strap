/**
 * Chooses the CI jobs that a pull request needs, from the files it changes. The `plan` job of
 * `.github/workflows/ci.yml` applies these rules through `ci-plan.ts`.
 *
 * It only ever narrows down a pull request. A push to `main` and a manual run get every job, so a
 * problem that a rule here misses still shows up as soon as the change is merged. A file that no
 * rule knows gets every job too, so a new folder is safe before anybody adds a rule for it.
 */

/** One entry of the `suites` matrix. `system` is only the label that GitHub shows. */
interface ISuiteJob {
    readonly suite: string;
    readonly os: string;
    readonly system: 'Linux' | 'Windows';
}

/** What the later jobs run. The static checks and unit tests always run, on each of `systems`. */
interface IPlan {
    readonly systems: readonly string[];
    readonly suites: readonly ISuiteJob[];
    readonly docs: boolean;
    readonly compatibility: boolean;
}

/** What one kind of file can break. */
interface INeeds {
    /** Suites by name. `Generated projects` includes the two halves that Windows runs. */
    readonly suites?: readonly string[];
    /** Whether the documentation site is built. */
    readonly docs?: boolean;
    /** Whether the oldest and newest versions and every package manager are tested. */
    readonly compatibility?: boolean;
    /** Whether Linux alone is enough, because the file cannot behave differently per system. */
    readonly linuxOnly?: boolean;
}

const LINUX = 'ubuntu-24.04';
const WINDOWS = 'windows-2025';

const PAGE_OBJECTS = 'Page objects';
const FIREFOX = 'Firefox';
const WEBKIT = 'WebKit';
const API_AND_TARGETS = 'API and targets';
const GENERATED_PROJECTS = 'Generated projects';

/**
 * Every suite job. Creating projects is several times slower on Windows, so only Windows splits
 * them. Firefox and WebKit are tested on Linux only.
 */
const SUITE_JOBS: readonly ISuiteJob[] = [
    { suite: PAGE_OBJECTS, os: LINUX, system: 'Linux' },
    { suite: FIREFOX, os: LINUX, system: 'Linux' },
    { suite: WEBKIT, os: LINUX, system: 'Linux' },
    { suite: API_AND_TARGETS, os: LINUX, system: 'Linux' },
    { suite: GENERATED_PROJECTS, os: LINUX, system: 'Linux' },
    { suite: PAGE_OBJECTS, os: WINDOWS, system: 'Windows' },
    { suite: API_AND_TARGETS, os: WINDOWS, system: 'Windows' },
    { suite: `${GENERATED_PROJECTS} 1/2`, os: WINDOWS, system: 'Windows' },
    { suite: `${GENERATED_PROJECTS} 2/2`, os: WINDOWS, system: 'Windows' },
];

const EVERYTHING: INeeds = {
    suites: [PAGE_OBJECTS, FIREFOX, WEBKIT, API_AND_TARGETS, GENERATED_PROJECTS],
    docs: true,
    compatibility: true,
};

/**
 * The first matching rule decides. `src/pom`, `src/api`, `src/auth`, `src/lib` and `src/log` have no
 * rule on purpose: they use each other, so a change to one of them can break any suite.
 */
const RULES: readonly (readonly [RegExp, INeeds])[] = [
    // A manifest changes what is installed, wherever it is.
    [/(?:^|\/)package\.json$/u, EVERYTHING],
    [/^src\/.+\.test\.ts$/u, {}],
    // Notes for contributors, and what GitHub reads. Neither is shipped nor on the site.
    [/^(?:CHANGELOG|CONTRIBUTING|SECURITY)\.md$|^(?:src|tools)\/.+\.md$/u, { linuxOnly: true }],
    [
        /^\.github\/(?:CODEOWNERS$|dependabot\.yml$|ISSUE_TEMPLATE\/|[A-Z_]+\.md$)/u,
        { linuxOnly: true },
    ],
    [/^tools\/lint\//u, { linuxOnly: true }],
    [/^tools\/docs\//u, { docs: true, linuxOnly: true }],
    // Shipped in the package, whose links and contents `tests/readme-links.ts` checks.
    [
        /^(?:docs\/.+\.md|README\.md|LICENSE)$/u,
        { suites: [GENERATED_PROJECTS], docs: true, linuxOnly: true },
    ],
    // The page objects do not use the command line or what it writes.
    [
        /^(?:src\/(?:cli\.ts$|scaffold\/|ui\/)|templates\/)/u,
        { suites: [API_AND_TARGETS, GENERATED_PROJECTS], docs: true, compatibility: true },
    ],
    [/^examples\//u, { suites: [API_AND_TARGETS] }],
    [/^tests\/pom\//u, { suites: [PAGE_OBJECTS, FIREFOX, WEBKIT] }],
    [/^tests\/auth\//u, { suites: [API_AND_TARGETS, FIREFOX, WEBKIT] }],
    [/^tests\/targets\//u, { suites: [API_AND_TARGETS] }],
    [/^tests\/python\//u, { suites: [API_AND_TARGETS], linuxOnly: true }],
    // The other files in `tests/api` make the API fixture, which every suite uses.
    [/^tests\/api\/[^/]+\.(?:spec|cases|check|config)\.ts$/u, { suites: [API_AND_TARGETS] }],
    [
        /^tests\/(?:generated-project|javascript-project|readme-links)\.ts$/u,
        { suites: [GENERATED_PROJECTS] },
    ],
    [
        /^tests\/(?:consumer-import|quick-start)\.ts$/u,
        { suites: [GENERATED_PROJECTS], compatibility: true },
    ],
    [/^tests\/compatibility\.ts$/u, { compatibility: true }],
];

/** Returns what a changed file can break. */
function needsOf(file: string): INeeds {
    return RULES.find(([pattern]) => pattern.test(file))?.[1] ?? EVERYTHING;
}

/** Whether a job belongs to a suite. The halves on Windows belong to the suite they split. */
function isPartOf(job: ISuiteJob, suite: string): boolean {
    return job.suite === suite || job.suite.startsWith(`${suite} `);
}

/** Returns the jobs for some needs, which add up. */
function planOf(needs: readonly INeeds[]): IPlan {
    const suites = needs.flatMap((need) =>
        SUITE_JOBS.filter(
            (job) =>
                (need.linuxOnly !== true || job.os === LINUX) &&
                need.suites?.some((suite) => isPartOf(job, suite)) === true,
        ),
    );
    return {
        systems: needs.every((need) => need.linuxOnly === true) ? [LINUX] : [LINUX, WINDOWS],
        suites: SUITE_JOBS.filter((job) => suites.includes(job)),
        docs: needs.some((need) => need.docs === true),
        compatibility: needs.some((need) => need.compatibility === true),
    };
}

/**
 * Returns the jobs to run.
 *
 * @param files - The files that a pull request changes, or `undefined` for every job.
 * @param branch - The branch of the pull request. Dependabot's "tooling" group is never shipped, so
 *   it runs on Linux only and skips compatibility.
 */
export function planJobs(files: readonly string[] | undefined, branch = ''): IPlan {
    if (files === undefined || files.length === 0) {
        return planOf([EVERYTHING]);
    }
    if (branch.startsWith('dependabot/bun/tooling-')) {
        return planOf([{ ...EVERYTHING, compatibility: false, linuxOnly: true }]);
    }
    return planOf(files.map(needsOf));
}
