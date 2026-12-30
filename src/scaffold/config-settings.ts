// The parts of a generated Playwright config that depend on the chosen options. `add` prints the
// same lines for a project that already has a config.

import { quote } from '../generate/index.ts';
import { installBrowser } from '../browsers/names.ts';
import { SCORES } from '../pom/lighthouse/scores.ts';
import { UI_SETTINGS, UI_TEST_KINDS } from '../ui/settings.ts';
import { DEFAULT_TESTS_DIR, type IScaffoldOptions } from './options.ts';

/** The imports of a generated config with its own environment file. */
export const OWN_CONFIG_IMPORTS = [
    "import { defineConfig } from 'pw-booty-strap';",
    "import { ENV } from './env.js';",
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
 * @returns The lines for the config.
 *
 * @internal
 */
export function siteAddressLines(url: string): readonly string[] {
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
 * The import that `add` prints for a config with typed APIs or page objects.
 *
 * @internal
 */
export const CONFIG_IMPORTS = ["import { defineConfig } from 'pw-booty-strap';"] as const;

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
    "  api: { example: { schema: 'docs/api-schema/example.yaml' } },",
    ...(testsDir === DEFAULT_TESTS_DIR
        ? ['  apiOptions: { cleanUp: true },']
        : [
              '  apiOptions: {',
              `    output: ${quote(`${testsDir}/api`)},`,
              ...(hasIdentities ? identitiesLines(testsDir) : []),
              '    cleanUp: true,',
              '  },',
          ]),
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
    return (
        options.pom &&
        options.browsers.some((name) =>
            ['chromium', 'chrome', 'msedge'].includes(installBrowser(name)),
        )
    );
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
        `    pages: ${quote(`${options.testsDir}/pages/*.page.ts`)},`,
        `    // fixtures: ${quote(`${options.testsDir}/fixtures.ts`)}, // your own \`test\`, once you have one`,
        '    // The kinds of tests to write. `false` leaves one out.',
        ...UI_TEST_KINDS.map((kind) =>
            kind === 'lighthouse'
                ? lighthouseLines(options).join('\n')
                : `    ${kind}: true, // ${UI_SETTINGS[kind].note}`,
        ),
        '  },',
    ];
}

/**
 * Shows the default scores for each Lighthouse device in a new config.
 *
 * @param options - The project's browsers and layers.
 * @returns The Lighthouse setting.
 */
function lighthouseLines(options: TProjectOptions): readonly string[] {
    if (!usesLighthouse(options)) {
        return ['    lighthouse: false, // Lighthouse needs Chromium'];
    }
    return [
        '    lighthouse: {',
        ...['desktop', 'mobile'].flatMap((device) => [
            `      ${device}: {`,
            ...SCORES.map(
                ([name, , minimum]) =>
                    `        ${name}: ${typeof minimum === 'number' ? String(minimum) : quote(minimum)},`,
            ),
            '      },',
        ]),
        '    },',
    ];
}
