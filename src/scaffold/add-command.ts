// The `add` subcommand: parses its arguments, adds the layer and says what is left to do.

import path from 'node:path';
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { flagSuggestion, nearestMatch } from '../lib/nearest-match.ts';
import { shellQuote } from '../lib/shell-quote.ts';
import { enableVerbose, LOGGER } from '../log/index.ts';
import { planAddition, type IAdditionPlan } from './add.ts';
import {
    apiConfigLines,
    CONFIG_IMPORTS,
    identitiesLines,
    lighthouseLines,
    projectLines,
    uiConfigLines,
} from './config-settings.ts';
import { localInstall } from './local-install.ts';
import { OptionsError, PACKAGE_MANAGER_COMMANDS } from './options.ts';
import { addExactCommand } from './package-manager.ts';
import { writeFiles } from './scaffold.ts';
import { OPTIONAL_LAYERS, OWN_PACKAGE_NAME, type TOptionalLayer } from './templates.ts';

/** The flags of `add`. */
const ADD_OPTIONS = {
    'package-manager': { type: 'string', short: 'p' },
    'dry-run': { type: 'boolean', short: 'n' },
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/**
 * Parses the arguments that follow `add`.
 *
 * @param argv - The arguments after `add`.
 * @returns The flag values and positionals.
 * @throws {@link OptionsError} If an unknown flag is close to a known one.
 * @throws `TypeError` For any other usage mistake that `parseArgs` reports.
 */
function parseAddArgs(argv: readonly string[]) {
    try {
        return parseArgs({ args: [...argv], allowPositionals: true, options: ADD_OPTIONS });
    } catch (error: unknown) {
        const suggestion = flagSuggestion(argv, Object.keys(ADD_OPTIONS));
        if (suggestion !== undefined) {
            throw new OptionsError(`${suggestion}\nRun with --help for usage.`);
        }
        throw error;
    }
}

/**
 * Checks the layer argument.
 *
 * @param word - The first positional argument, if any.
 * @returns The layer it names.
 * @throws {@link OptionsError} If it is missing or names no layer.
 */
function toLayer(word: string | undefined): TOptionalLayer {
    const layer = OPTIONAL_LAYERS.find((name) => name === word);
    if (layer !== undefined) {
        return layer;
    }
    const meant = word === undefined ? undefined : nearestMatch(word, OPTIONAL_LAYERS, 1);
    throw new OptionsError(
        [
            word === undefined ? 'add needs to know what to add.' : `Cannot add "${word}".`,
            ...(meant === undefined ? [] : [`Did you mean ${meant}?`]),
            `Use: pw-booty-strap add ${OPTIONAL_LAYERS.join('|')} [directory]`,
        ].join(' '),
    );
}

/** What to know about a config that `add` created. */
const NEW_CONFIG_NOTE = [
    'Your project had no Playwright config, so playwright.config.ts is new.',
    'It runs the tests in tests/. If yours are elsewhere, change its testDir.',
] as const;

/**
 * Says whether Playwright finds the new specs.
 *
 * @param plan - What was added.
 * @returns One section, or none for a layer without specs.
 */
function folderNote(plan: IAdditionPlan): readonly (readonly string[])[] {
    const { files, folderProblem, options } = plan;
    if (folderProblem !== undefined) {
        return [
            [
                folderProblem,
                `Playwright only runs the new specs if your testDir includes ${options.testsDir}/.`,
            ],
        ];
    }
    return files.some((file) => file.path.endsWith('.spec.ts'))
        ? [
              [
                  `The new specs are in ${options.testsDir}/, where your Playwright config looks for tests.`,
                  'If it has a testMatch, rename them to fit it.',
              ],
          ]
        : [];
}

/**
 * Lists the edits to make to a Playwright config that the project already has.
 *
 * @param plan - What was added.
 * @returns The lines of each section.
 */
function configEdits(plan: IAdditionPlan): readonly (readonly string[])[] {
    const { options, hasIdentities } = plan;
    const identities = options.auth ? identitiesLines(options.testsDir) : [];
    return [
        ...(options.api || options.pom
            ? [
                  [
                      "In your Playwright config, use these imports. Remove defineConfig from your own import of '@playwright/test', and do not import devices twice:",
                      ...CONFIG_IMPORTS.map((line) => `  ${line}`),
                      'Then add to its settings:',
                      ...(options.api
                          ? apiConfigLines(options.testsDir, hasIdentities)
                          : uiConfigLines(options)),
                  ],
                  ...(lighthouseLines(options).length === 0
                      ? []
                      : [['And to its `use`:', ...lighthouseLines(options)]]),
                  [
                      'To run some tests once instead of in every browser, change its projects to these. Keep your own settings and browsers.',
                      'If your projects choose tests by tag already, add these tags to theirs, as in withTag(TAGS.layer.api, TAGS.check.accessibility, TAGS.check.performance):',
                      '  projects: [',
                      ...projectLines(options),
                      '  ],',
                  ],
              ]
            : []),
        // Traces and HTML reports store request headers, so a project that sends tokens turns
        // them off.
        ...(options.api || options.auth
            ? [
                  [
                      'Reports and traces can store tokens. In your Playwright config, set:',
                      "  reporter: 'list',",
                      "  use: { trace: 'off' },",
                  ],
              ]
            : []),
        ...(identities.length === 0
            ? []
            : [['If your Playwright config lists APIs, add to its `apiOptions`:', ...identities]]),
        ...folderNote(plan),
    ];
}

/**
 * Lists what the user has to know or type into existing files.
 *
 * @param plan - What was added.
 * @returns The text, one section per subject.
 */
function manualEdits(plan: IAdditionPlan): string {
    const sections = [
        ...(plan.manifestDir === plan.targetDir
            ? []
            : [
                  [
                      'This project has no package.json of its own, so it uses the one above it.',
                      'Make the changes to package.json and .gitignore below in this folder:',
                      `  ${plan.manifestDir}`,
                  ],
              ]),
        ...(plan.outdated.length === 0
            ? []
            : [
                  [
                      'Your package.json lists older or different versions than this package supports:',
                      ...plan.outdated.map(
                          ({ name, listed, needed }) => `  ${name} ${listed} (needs ${needed})`,
                      ),
                      'The install command below changes them. Commit your work first.',
                  ],
              ]),
        ...(plan.scripts.length === 0
            ? []
            : [
                  [
                      'Add to "scripts" in package.json:',
                      ...plan.scripts.map(
                          ([name, command]) => `  "${name}": ${JSON.stringify(command)},`,
                      ),
                  ],
              ]),
        ...(plan.createsConfig ? [NEW_CONFIG_NOTE] : configEdits(plan)),
        ...(plan.ignored.length === 0
            ? []
            : [['Add to .gitignore:', ...plan.ignored.map((line) => `  ${line}`)]]),
        [
            `Browsers are not installed for you. If any is missing, run: ${PACKAGE_MANAGER_COMMANDS[plan.options.packageManager].exec} playwright install`,
        ],
    ];
    return sections.map((lines) => lines.join('\n')).join('\n\n');
}

/**
 * Prints what was written, the edits to make and the commands to run.
 *
 * @param plan - What was added.
 * @param directory - The directory argument as typed, or `undefined` when none was given.
 * @returns A promise that settles once the text is printed.
 */
async function printAdded(plan: IAdditionPlan, directory: string | undefined): Promise<void> {
    const { packageManager } = plan.options;
    const local = await localInstall(plan.options);
    const needsOwn = plan.dependencies.some(([name]) => name === OWN_PACKAGE_NAME);
    // A checkout puts itself in package.json first, so it is not fetched from the registry.
    const fromCheckout = needsOwn ? local.steps : [];
    const packages = plan.dependencies.filter(
        ([name]) => name !== OWN_PACKAGE_NAME || fromCheckout.length === 0,
    );
    // Packages and scripts belong to the `package.json`, wherever it is.
    const folder =
        plan.manifestDir === plan.targetDir
            ? directory
            : path.relative(process.cwd(), plan.manifestDir);
    const steps = [
        ...(folder === undefined || folder === '' ? [] : [`cd ${shellQuote(folder)}`]),
        ...fromCheckout,
        ...(packages.length > 0
            ? [addExactCommand(packageManager, packages, plan.installFlags)]
            : fromCheckout.length > 0
              ? [`${packageManager} install`]
              : []),
        ...plan.scriptsToRun.map((name) => `${packageManager} run ${name}`),
    ];
    LOGGER.info(
        [
            `Added ${plan.files.length} files to ${plan.targetDir}\n${plan.files.map((file) => `  ${file.path}`).join('\n')}`,
            manualEdits(plan),
            ...(steps.length === 0
                ? []
                : [`Then run:\n${steps.map((step) => `  ${step}`).join('\n')}`]),
        ].join('\n\n') + (fromCheckout.length === 0 ? '' : `\n${local.note}`),
    );
}

/**
 * Runs `pw-booty-strap add`.
 *
 * @param argv - The arguments after `add`.
 * @param help - The text printed for `--help`.
 * @returns The process exit code, `0` on success.
 * @throws {@link OptionsError} For wrong arguments, or a directory that is not a project.
 * @throws {@link ConflictError} If a file of the layer already exists. Nothing is written.
 *
 * @internal
 */
export async function runAdd(argv: readonly string[], help: string): Promise<number> {
    const { values, positionals } = parseAddArgs(argv);
    if (values.verbose === true) {
        enableVerbose();
    }
    if (values.help === true) {
        LOGGER.info(help);
        return 0;
    }
    const [word, directory, ...rest] = positionals;
    const layer = toLayer(word);
    if (rest.length > 0) {
        throw new OptionsError(`Expected at most one directory, got ${rest.length + 1}.`);
    }
    const plan = await planAddition({
        layer,
        targetDir: path.resolve(directory ?? '.'),
        packageManager: values['package-manager'],
    });
    if (values['dry-run'] === true) {
        LOGGER.info(plan.files.map((file) => file.path).join('\n'));
        return 0;
    }
    await writeFiles(plan);
    await printAdded(plan, directory);
    return 0;
}
