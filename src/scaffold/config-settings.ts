// The parts of a generated Playwright config that depend on the chosen options. `add` prints the
// same lines for a project that already has a config.

import { quote } from '../generate/index.ts';
import type { ILighthouseScores } from '../pom/lighthouse/index.ts';
import { SCORES } from '../pom/lighthouse/scores.ts';
import { UI_SETTINGS, UI_TEST_KINDS } from '../ui/settings.ts';
import { DEFAULT_TESTS_DIR, type IScaffoldOptions, type TBrowser } from './options.ts';

/** Playwright device descriptor used for each browser project in the generated config. */
const DEVICE_BY_BROWSER = {
    chromium: 'Desktop Chrome',
    firefox: 'Desktop Firefox',
    webkit: 'Desktop Safari',
} as const satisfies Record<TBrowser, string>;

/** The import that the `projects` of a config need. */
const DEVICES_IMPORT = "import { devices } from '@playwright/test';";

/** The imports of a new config whose projects choose tests by tag. */
export const OWN_CONFIG_IMPORTS = [
    DEVICES_IMPORT,
    "import { defineConfig, withTag } from 'pw-booty-strap';",
    "import { TAGS } from './tests/tags.js';",
].join('\n');

/** The `reporter` setting of a project that only drives pages. */
export const HTML_REPORTER = "  reporter: 'html',";

/**
 * The `reporter` setting of a project that sends API credentials.
 *
 * @remarks
 * Playwright's HTML report stores the headers of a request that got no response, even in a test
 * that passes, so for these projects it is opt-in.
 */
export const LIST_REPORTER = [
    "  reporter: 'list',",
    '  // An HTML report can hold tokens and other secrets, even when every test passes.',
    '  // To opt in, use this instead of the line above, and do not share the report:',
    "  // reporter: 'html',",
].join('\n');

/** The `trace` setting of a project that only drives pages. */
export const RETRY_TRACE = "    trace: 'on-first-retry',";

/**
 * The `trace` setting of a project that sends API credentials.
 *
 * @remarks
 * A trace stores every API request with its headers, and Playwright cannot redact it, so for these
 * projects it is opt-in.
 */
export const NO_TRACE = [
    "    trace: 'off',",
    '    // A trace can hold tokens and other secrets, because it records every API request.',
    '    // To opt in, use this instead of the line above, and do not share the trace:',
    "    // trace: 'on-first-retry',",
].join('\n');

/**
 * Writes the `baseURL` setting, which belongs under `use`.
 *
 * @param url - The site's address, from {@link IScaffoldOptions.url}.
 * @returns The lines, which are an example in a comment without an address.
 *
 * @internal
 */
export function siteAddressLines(url: string | undefined): readonly string[] {
    if (url === undefined) {
        return ["    // baseURL: 'http://localhost:3000',"];
    }
    return [
        // Only an address with a path ends with a slash.
        ...(url.endsWith('/')
            ? [
                  "    // Open pages below this address with './login'. '/login' starts at the domain.",
              ]
            : []),
        `    baseURL: ${quote(url)},`,
    ];
}

/**
 * The imports that a config with typed APIs or page objects needs, for `add` to print. A new project
 * has its own `TAGS` instead.
 *
 * @internal
 */
export const CONFIG_IMPORTS = [
    DEVICES_IMPORT,
    "import { defineConfig, TAGS, withTag } from 'pw-booty-strap';",
] as const;

/**
 * Writes the `apiOptions` line that names the identities, for tests outside `tests/`.
 *
 * @param testsDir - The folder of the tests.
 * @returns The line, or none where the generator finds the file by itself.
 *
 * @internal
 */
export function identitiesLines(testsDir: string): readonly string[] {
    return testsDir === DEFAULT_TESTS_DIR
        ? []
        : [`    identities: ${quote(`${testsDir}/auth/identities.ts`)},`];
}

/**
 * Writes the `api` setting that a config starts with, for new projects and for `add` to print.
 *
 * @param testsDir - The folder of the tests.
 * @param hasIdentities - Whether the project has the identities of the `auth` layer.
 * @returns The lines.
 *
 * @internal
 */
export const apiConfigLines = (testsDir: string, hasIdentities = false): readonly string[] => [
    '  // Run `api:generate` after changing this or the schema.',
    '  api: {',
    '    example: {',
    '      // A URL is recommended: the schema is fetched and a snapshot is saved in docs/api-schema/snapshots/.',
    '      // A local file (or a list of files) is also accepted and is never modified.',
    "      schema: 'docs/api-schema/example.yaml',",
    "      // baseUrl: 'https://api.example.com',",
    "      // How `filterBy` finds records: 'auto' (default), 'query' (the API filters) or 'local'.",
    "      // filter: 'local',",
    '    },',
    '  },',
    '  apiOptions: {',
    ...(testsDir === DEFAULT_TESTS_DIR
        ? []
        : [`    output: ${quote(`${testsDir}/api`)}, // the typed clients`]),
    ...(hasIdentities ? identitiesLines(testsDir) : []),
    '    // Deletes what tests create through your APIs, also after a run that was stopped.',
    '    cleanUp: true,',
    '    // Also writes tests for every endpoint, to generated/api/ in your testDir.',
    '    // Those tests create, change and delete records at `baseUrl` (without one, the',
    "    // schema's first server), so point it at a test environment.",
    '    // generateTests: true,',
    '    // For an environment that is thrown away: also run tests whose data cannot be deleted.',
    '    // allowPermanent: true,',
    '  },',
];

/** The options that decide which projects a config has. */
type TProjectOptions = Pick<IScaffoldOptions, 'api' | 'browsers' | 'pom'>;

/** The options that decide the `ui` setting. */
type TUiOptions = Pick<IScaffoldOptions, 'testsDir'> & TProjectOptions;

/**
 * Whether a project gets Lighthouse tests. They need page objects to check, and Chromium.
 *
 * @param options - The browsers and layers.
 * @returns `true` when it does.
 *
 * @internal
 */
export function usesLighthouse(options: TProjectOptions): boolean {
    return options.pom && options.browsers.includes('chromium');
}

/**
 * Writes the `ui` setting that a config starts with, for new projects and for `add` to print: every
 * kind of test, so that nobody has to look up what can be turned off.
 *
 * @param options - The browsers, layers and folder of the tests.
 * @returns The lines, or none without page objects.
 *
 * @internal
 */
export function uiConfigLines(options: TUiOptions): readonly string[] {
    if (!options.pom) {
        return [];
    }
    return [
        '  // The page objects that `ui:generate` writes tests for, to generated/ui/ in your testDir.',
        '  ui: {',
        `    pages: ${quote(`${options.testsDir}/pages/index.ts`)},`,
        `    // fixtures: ${quote(`${options.testsDir}/fixtures.ts`)}, // your own \`test\`, once you have one`,
        '    // The kinds of tests to write. `false` leaves one out.',
        ...UI_TEST_KINDS.map((kind) =>
            kind === 'lighthouse' && !usesLighthouse(options)
                ? '    lighthouse: false, // Lighthouse needs Chromium'
                : `    ${kind}: true, // ${UI_SETTINGS[kind].note}`,
        ),
        '  },',
    ];
}

/** What to know about a score that only gets reported, in the config. */
const REPORTED_SCORES: Readonly<Partial<Record<keyof ILighthouseScores, string>>> = {
    accessibility: ' // only reported: the accessibility tests check it',
    agenticBrowsing: ' // only reported: how well AI agents can use the page',
};

/**
 * Writes the settings of the Lighthouse checks, which belong under `use`: every score with its default,
 * so that nobody has to look it up.
 *
 * @param options - The browsers and layers.
 * @returns The lines, or none for a project without Lighthouse tests.
 *
 * @internal
 */
export function lighthouseLines(options: TProjectOptions): readonly string[] {
    return usesLighthouse(options)
        ? [
              '    // The lowest Lighthouse scores that pass, from 0 to 100. `false` leaves one out.',
              '    lighthouseOptions: {',
              ...SCORES.map(
                  ([option, , minimum]) =>
                      `      ${option}: ${String(minimum)},${REPORTED_SCORES[option] ?? ''}`,
              ),
              '      desktop: true,',
              '      mobile: true, // or scores of its own, such as `{ performance: 40 }`',
              '    },',
          ]
        : [];
}

/**
 * Writes the `projects` of a config: one for each browser, and one for each kind of test that needs
 * to run only once.
 *
 * @param options - The browsers and layers.
 * @returns The lines, indented to sit inside the `projects` array.
 *
 * @internal
 */
export function projectLines(options: TProjectOptions): readonly string[] {
    const { api, pom, browsers } = options;
    const [first = 'chromium'] = browsers;
    const useOf = (browser: TBrowser): string =>
        `use: { ...devices['${DEVICE_BY_BROWSER[browser]}'] }`;
    const lighthouse = usesLighthouse(options);
    const once = [
        ...(api ? ['TAGS.layer.api'] : []),
        ...(pom ? ['TAGS.check.accessibility'] : []),
        ...(lighthouse ? ['TAGS.check.performance'] : []),
    ];
    if (once.length === 0) {
        return browsers.map((browser) => `    { name: '${browser}', ${useOf(browser)} },`);
    }
    const project = (name: string, ...settings: readonly string[]): readonly string[] => [
        '    {',
        ...[`name: '${name}'`, ...settings].map((setting) => `      ${setting},`),
        '    },',
    ];
    return [
        '    // Tests with these tags run once. Every other test runs in each browser below.',
        ...(api ? ["    { name: 'api', grep: withTag(TAGS.layer.api) },"] : []),
        ...(pom
            ? project('accessibility', 'grep: withTag(TAGS.check.accessibility)', useOf(first))
            : []),
        ...(lighthouse
            ? project('lighthouse', 'grep: withTag(TAGS.check.performance)', useOf('chromium'))
            : []),
        ...browsers.flatMap((browser) =>
            project(browser, `grepInvert: withTag(${once.join(', ')})`, useOf(browser)),
        ),
    ];
}
