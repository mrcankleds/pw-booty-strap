// Writes the GitHub Actions workflow of a project. Its parts depend on the project so much that it
// is put together here, and not kept as a template.

import { shellQuote } from '../../lib/process/index.ts';
import { PACKAGE_MANAGER_COMMANDS, type TPackageManager } from '../options.ts';

/** The actions, pinned to full commit hashes, so that a moved tag cannot change what runs. */
const ACTIONS = {
    checkout: 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    node: 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
    upload: 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2',
    pnpm: 'pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1',
    bun: 'oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0',
} as const;

/**
 * What the workflow of a project depends on. Every path starts at the root of the Git repository,
 * has forward slashes, and is `.` for the root itself.
 *
 * @internal
 */
export interface IWorkflowSettings {
    /** The package manager. */
    readonly packageManager: TPackageManager;
    /** Whether that is Yarn 2 or later. */
    readonly isLaterYarn: boolean;
    /** The pnpm version to install, or `undefined` when `package.json` names one. */
    readonly pnpmVersion: string | undefined;
    /** The folder of the project. */
    readonly folder: string;
    /** The folder to install the packages in, which has the lockfile. */
    readonly installFolder: string;
    /** The name of the lockfile. */
    readonly lockfile: string;
    /** What to install for the tests, or none for all of Playwright's own browsers. */
    readonly browsers: readonly string[];
    /** The Playwright config from the project's folder, unless Playwright finds it itself. */
    readonly config: string | undefined;
    /** Whether to write the API clients before the tests. */
    readonly hasApis: boolean;
    /** The folder of the HTML report to keep, or `undefined` to keep none. */
    readonly report: string | undefined;
    /** The address in the example of a variable. */
    readonly url: string;
}

/** The root of the repository. */
const ROOT = '.';

/** The lines of one step, the first of them without its dash. */
type TStep = readonly string[];

/**
 * Writes a value of the workflow.
 *
 * @param value - The text.
 * @returns It as it is or, if YAML could read that as something else, in double quotes.
 */
const yaml = (value: string): string =>
    /^[\w./](?:[\w./ '=@-]|:(?=\S))*$/u.test(value) ? value : JSON.stringify(value);

/**
 * Writes something for GitHub to work out.
 *
 * @param code - The expression.
 * @returns It in GitHub's brackets.
 */
const expression = (code: string): string => `\${{ ${code} }}`;

/**
 * Finds a file of the repository.
 *
 * @param folder - Its folder.
 * @param name - Its name.
 * @returns Its path from the root.
 */
const inFolder = (folder: string, name: string): string =>
    folder === ROOT ? name : `${folder}/${name}`;

/**
 * Lists the steps that install Node and the package manager.
 *
 * @param settings - What the workflow depends on.
 * @returns The steps, in the order that caching needs: setup-node asks the manager for its cache.
 */
function toolSteps(settings: IWorkflowSettings): readonly TStep[] {
    const { packageManager, installFolder, lockfile, pnpmVersion } = settings;
    const isNested = installFolder !== ROOT;
    const manifest = yaml(inFolder(installFolder, 'package.json'));
    const node = (cache: readonly string[]): TStep => [
        `uses: ${ACTIONS.node}`,
        'with:',
        '  node-version: 24.x',
        ...cache,
    ];
    if (packageManager === 'bun') {
        return [
            [
                `uses: ${ACTIONS.bun}`,
                ...(isNested ? ['with:', `  bun-version-file: ${manifest}`] : []),
            ],
            // Playwright runs in Node.
            node([]),
        ];
    }
    const inputs = [
        ...(pnpmVersion === undefined ? [] : [`  version: ${pnpmVersion}`]),
        ...(isNested ? [`  package_json_file: ${manifest}`] : []),
    ];
    return [
        ...(packageManager === 'pnpm'
            ? [[`uses: ${ACTIONS.pnpm}`, ...(inputs.length === 0 ? [] : ['with:', ...inputs])]]
            : []),
        // It installs the version that package.json names.
        ...(settings.isLaterYarn ? [['run: corepack enable']] : []),
        node([
            `  cache: ${packageManager}`,
            ...(isNested
                ? [`  cache-dependency-path: ${yaml(inFolder(installFolder, lockfile))}`]
                : []),
        ]),
    ];
}

/**
 * Finds the command that installs exactly what the lockfile lists.
 *
 * @param settings - What the workflow depends on.
 * @returns The command, which fails when the lockfile does not fit `package.json`.
 */
function installCommand(settings: IWorkflowSettings): string {
    const { packageManager, isLaterYarn } = settings;
    if (packageManager === 'npm') {
        return 'npm ci';
    }
    const flag = isLaterYarn ? '--immutable' : '--frozen-lockfile';
    return `${PACKAGE_MANAGER_COMMANDS[packageManager].install} ${flag}`;
}

/**
 * Lists the steps from installing the packages to the tests.
 *
 * @param settings - What the workflow depends on.
 * @returns The steps.
 */
function testSteps(settings: IWorkflowSettings): readonly TStep[] {
    const { packageManager, folder, installFolder, browsers, config, hasApis, url } = settings;
    const { exec } = PACKAGE_MANAGER_COMMANDS[packageManager];
    // The build server runs Linux, whatever this computer runs.
    const flag = config === undefined ? '' : ` --config ${shellQuote(config, 'linux')}`;
    const run = (command: string): string => `run: ${yaml(command)}`;
    return [
        [
            run(installCommand(settings)),
            ...(installFolder === folder ? [] : [`working-directory: ${yaml(installFolder)}`]),
        ],
        [
            '# List the same browsers as your Playwright config.',
            run([exec, 'playwright install --with-deps', ...browsers].join(' ')),
        ],
        ...(hasApis
            ? [
                  [
                      '# Uses the saved schemas, and makes no request.',
                      run(`${exec} pw-booty-strap generate-api --offline${flag}`),
                  ],
              ]
            : []),
        [
            run(`${exec} playwright test${flag}`),
            '# What your tests read from the environment, if anything:',
            '# env:',
            `#   BASE_URL: ${yaml(url)}`,
            `#   EXAMPLE_CLIENT_SECRET: ${expression('secrets.EXAMPLE_CLIENT_SECRET')}`,
        ],
    ];
}

/**
 * Lists the step that keeps the report.
 *
 * @param report - The folder of the report, from the root of the repository.
 * @returns The step, or none without a report.
 */
const reportSteps = (report: string | undefined): readonly TStep[] =>
    report === undefined
        ? []
        : [
              [
                  `uses: ${ACTIONS.upload}`,
                  `if: ${expression('!cancelled()')}`,
                  'with:',
                  '  name: playwright-report',
                  `  path: ${yaml(`${report}/`)}`,
                  '  retention-days: 7',
              ],
          ];

/**
 * Writes the lines of a step.
 *
 * @param step - The step. Comments at its start go above the dash.
 * @returns Its lines, indented for `steps`.
 */
function stepLines(step: TStep): readonly string[] {
    const start = step.findIndex((line) => !line.startsWith('#'));
    return step.map(
        (line, index) =>
            `${index === start ? '      - ' : index < start ? '      ' : '        '}${line}`,
    );
}

/**
 * Writes the workflow that runs a project's tests on GitHub Actions.
 *
 * @param settings - What it depends on.
 * @returns The text of the file.
 *
 * @internal
 */
export function renderWorkflow(settings: IWorkflowSettings): string {
    const { folder, report } = settings;
    const isNested = folder !== ROOT;
    const steps: readonly TStep[] = [
        [`uses: ${ACTIONS.checkout}`, 'with:', '  persist-credentials: false'],
        ...toolSteps(settings),
        ...testSteps(settings),
        ...reportSteps(report),
    ];
    return [
        `name: ${yaml(isNested ? `End-to-end tests of ${folder}` : 'End-to-end tests')}`,
        '',
        'on:',
        '  pull_request:',
        '  push:',
        '    branches: [main, master]',
        '',
        'permissions:',
        '  contents: read',
        '',
        'jobs:',
        '  test:',
        '    runs-on: ubuntu-24.04',
        '    timeout-minutes: 30',
        ...(isNested
            ? ['    defaults:', '      run:', `        working-directory: ${yaml(folder)}`]
            : []),
        '    steps:',
        ...steps.flatMap(stepLines),
        '',
    ].join('\n');
}
