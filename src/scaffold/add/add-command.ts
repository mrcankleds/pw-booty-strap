// The `add` subcommand: parses its arguments, adds the layers and says what is left to do.

import path from 'node:path';
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { flagSuggestion, nearestMatch } from '../../lib/values/index.ts';
import { commandText, shellQuote } from '../../lib/process/index.ts';
import { enableVerbose, LOGGER } from '../../log/index.ts';
import { chooseAssistants, withAiValue } from '../ai/index.ts';
import { planAddition, type IAdditionPlan, type IAdditionRequest } from './add.ts';
import {
    apiConfigLines,
    CONFIG_IMPORTS,
    identitiesLines,
    siteAddressLines,
    uiConfigLines,
} from '../config-settings.ts';
import {
    previewCommands,
    reportProblem,
    runCommands,
    type IInstallRequest,
    type TCommand,
    localInstall,
    addExactCommand,
} from '../install/index.ts';
import { OptionsError, PACKAGE_MANAGER_COMMANDS, type IScaffoldOptions } from '../options.ts';
import { exists, writeFiles } from '../scaffold.ts';
import { OPTIONAL_LAYERS, OWN_PACKAGE_NAME, type TOptionalLayer } from '../templates.ts';

/** The flags of `add`. */
const ADD_OPTIONS = {
    'package-manager': { type: 'string', short: 'p' },
    url: { type: 'string' },
    install: { type: 'boolean' },
    ai: { type: 'string' },
    learning: { type: 'boolean' },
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
        return parseArgs({
            args: [...withAiValue(argv)],
            allowPositionals: true,
            options: ADD_OPTIONS,
        });
    } catch (error: unknown) {
        const suggestion = flagSuggestion(argv, Object.keys(ADD_OPTIONS));
        if (suggestion !== undefined) {
            throw new OptionsError(`${suggestion}\nRun with --help for usage.`);
        }
        throw error;
    }
}

/** The name that `add` knows ESLint by. It is no layer, because it only checks what the others add. */
const LINT = 'lint';

/** The name that `add` knows the GitHub Actions workflow by. */
const CI = 'ci';

/** The name that `add` knows the skill for AI assistants by. */
const AI = 'ai';

/** Everything that can be named after `add`. */
const ADDITIONS = [...OPTIONAL_LAYERS, LINT, CI, AI] as const;

/** What the words after `add` ask for. */
interface IAddWords {
    /** The layers, each once, in the order of {@link OPTIONAL_LAYERS}. */
    readonly layers: readonly TOptionalLayer[];
    /** Whether ESLint is among them. */
    readonly lint: boolean;
    /** Whether the GitHub Actions workflow is among them. */
    readonly ci: boolean;
    /** Whether the skill for AI assistants is among them. */
    readonly ai: boolean;
    /** The directory as typed, or `undefined` for the current one. */
    readonly directory: string | undefined;
}

/**
 * Tells whether a word names something to add.
 *
 * @param word - The word as typed.
 * @returns `true` for one of {@link ADDITIONS}.
 */
const isAddition = (word: string): word is (typeof ADDITIONS)[number] =>
    ADDITIONS.some((layer) => layer === word);

/**
 * Checks the first word after `add`, which has to be a layer.
 *
 * @param word - The word, if any.
 * @throws {@link OptionsError} If it is missing or names no layer.
 */
function assertLayer(word: string | undefined): void {
    if (word !== undefined && isAddition(word)) {
        return;
    }
    const meant = word === undefined ? undefined : nearestMatch(word, ADDITIONS, 1);
    throw new OptionsError(
        [
            word === undefined ? 'add needs to know what to add.' : `Cannot add "${word}".`,
            ...(meant === undefined ? [] : [`Did you mean ${meant}?`]),
            `Name one or more of ${ADDITIONS.join(', ')}, then the folder if it is not this one.`,
        ].join(' '),
    );
}

/**
 * Tells the layers apart from the directory.
 *
 * @param words - The positional arguments. A layer's name is always the layer, so a folder of that
 * name has to be written as a path, such as `./api`.
 * @returns The layers and the directory.
 * @throws {@link OptionsError} If the first word is no layer, a layer is named twice, or more than
 * one other word is left.
 */
function readWords(words: readonly string[]): IAddWords {
    assertLayer(words[0]);
    const named = words.filter(isAddition);
    const twice = named.find((layer, index) => named.indexOf(layer) !== index);
    if (twice !== undefined) {
        throw new OptionsError(
            `${twice} is named twice. If one of them is a folder, write ./${twice}`,
        );
    }
    const others = words.filter((word) => !isAddition(word));
    if (others.length > 1) {
        throw new OptionsError(
            `Expected at most one directory, got ${others.length}: ${others.join(', ')}. You can add ${ADDITIONS.join(', ')}.`,
        );
    }
    return {
        layers: OPTIONAL_LAYERS.filter((layer) => named.includes(layer)),
        lint: named.includes(LINT),
        ci: named.includes(CI),
        ai: named.includes(AI),
        directory: others[0],
    };
}

/**
 * Rejects a directory that is not there and looks like a mistyped layer.
 *
 * @param directory - The directory argument as typed.
 * @returns A promise that settles once the directory is accepted.
 * @throws {@link OptionsError} If it was probably meant as a layer.
 */
async function assertNotMistypedLayer(directory: string): Promise<void> {
    const meant = nearestMatch(directory, ADDITIONS, 1);
    if (meant !== undefined && !(await exists(path.resolve(directory)))) {
        throw new OptionsError(`There is no folder "${directory}". Did you mean ${meant}?`);
    }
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

/** The setting under `use` that keeps tokens out of traces. */
const TRACE_OFF = "trace: 'off'";

/**
 * Lists everything that belongs under `use`, for layers with Lighthouse checks or a site's address.
 *
 * @param options - The options the files were rendered with.
 * @returns One section, or none without either of them.
 */
function useEdits(options: IScaffoldOptions): readonly (readonly string[])[] {
    const { api, auth, pom, url } = options;
    if (url === undefined) {
        return [];
    }
    // These layers have a section before this one, which names the config.
    const place = api || pom ? 'And to its `use`' : 'In your Playwright config, add to its `use`';
    // In the same block, because a second `use` in the config would replace the first.
    const trace = api || auth ? [`    ${TRACE_OFF}, // a trace can store tokens`] : [];
    return [[`${place}, in place of any baseURL there:`, ...siteAddressLines(url), ...trace]];
}

/**
 * Lists the settings that keep tokens out of reports and traces. Both store request headers.
 *
 * @param options - The options the files were rendered with.
 * @returns One section, or none for a project that sends no tokens.
 */
function tokenEdits(options: IScaffoldOptions): readonly (readonly string[])[] {
    if (!options.api && !options.auth) {
        return [];
    }
    return useEdits(options).length > 0
        ? [['Reports can store tokens too. In your Playwright config, set:', "  reporter: 'list',"]]
        : [
              [
                  'Reports and traces can store tokens. In your Playwright config, set:',
                  "  reporter: 'list',",
                  `  use: { ${TRACE_OFF} },`,
              ],
          ];
}

/**
 * Lists the edits to make to a Playwright config that the project already has.
 *
 * @param plan - What was added.
 * @returns The lines of each section.
 */
function configEdits(plan: IAdditionPlan): readonly (readonly string[])[] {
    const { options, hasIdentities } = plan;
    // With the `api` layer, its own settings name the identities.
    const identities = options.auth && !options.api ? identitiesLines(options.testsDir) : [];
    return [
        ...(options.api || options.pom
            ? [
                  [
                      "In your Playwright config, use these imports. Remove defineConfig from your own import of '@playwright/test':",
                      ...CONFIG_IMPORTS.map((line) => `  ${line}`),
                      'Then add to its settings:',
                      ...(options.api ? apiConfigLines(options.testsDir, hasIdentities) : []),
                      ...uiConfigLines(options),
                  ],
              ]
            : []),
        ...useEdits(options),
        ...(options.api || options.pom
            ? [
                  [
                      'You can opt into browser selection by setting browsers: ENV.BROWSERS and importing ENV from your environment module.',
                      'This adds browser projects. Remove any old entries with the same names and move any custom settings you need before switching.',
                  ],
              ]
            : []),
        ...tokenEdits(options),
        ...(identities.length === 0
            ? []
            : [['If your Playwright config lists APIs, add to its `apiOptions`:', ...identities]]),
        ...folderNote(plan),
    ];
}

/**
 * Tells whether an addition asks for changes beside the `package.json`. A workflow needs none.
 *
 * @param plan - What was added.
 * @returns `true` if packages, scripts or ignored files are missing there.
 */
const changesManifest = (plan: IAdditionPlan): boolean =>
    [plan.dependencies, plan.scripts, plan.ignored].some((missing) => missing.length > 0);

/**
 * Lists what the user has to know or type into existing files.
 *
 * @param plan - What was added.
 * @returns The text, one section per subject.
 */
function manualEdits(plan: IAdditionPlan): string {
    const { options } = plan;
    const sections = [
        ...(plan.manifestDir === plan.targetDir || !changesManifest(plan)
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
                      'Your package.json lists older or different versions than you need here:',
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
        ...plan.notes,
        ...(plan.createsConfig ? [NEW_CONFIG_NOTE] : configEdits(plan)),
        ...environmentNotes(plan).map((note) => [note]),
        ...(plan.ignored.length === 0
            ? []
            : [['Add to .gitignore:', ...plan.ignored.map((line) => `  ${line}`)]]),
        ...(options.pom || options.api || options.auth
            ? [
                  [
                      `Browsers are not installed for you. If any is missing, run: ${PACKAGE_MANAGER_COMMANDS[options.packageManager].exec} playwright install`,
                  ],
              ]
            : []),
    ];
    return sections.map((lines) => lines.join('\n')).join('\n\n');
}

/**
 * Shows the environment settings to add without reading or printing existing values.
 *
 * @param plan - The files being added.
 * @returns The messages for preserved files and Git ignore rules.
 */
function environmentNotes(plan: IAdditionPlan): readonly string[] {
    const names = [
        'BASE_URL',
        'BROWSERS',
        'CI',
        ...(plan.options.auth ? ['EXAMPLE_CLIENT_SECRET'] : []),
    ];
    return [
        ...plan.keptEnv.map((file) => {
            if (file === '.env') {
                return 'Keeping .env. To opt into loading a test environment file, select it in your environment module and import that module from the Playwright config.';
            }
            return file === '.env.example'
                ? `Keeping ${file}. Add these example entries if missing:\n${names.map((name) => `  ${name}=`).join('\n')}`
                : `Keeping ${file}. To use the suggested settings, define BASE_URL and BROWSERS in your environment module.`;
        }),
        ...(plan.ignored.some((entry) => entry.endsWith('.env'))
            ? [
                  'Git does not ignore .env. Add the .env rule to .gitignore before putting credentials in it.',
              ]
            : []),
    ];
}

/** The commands that install what the layers need. */
interface IInstallation {
    /** The commands, to run beside the `package.json`. */
    readonly commands: readonly TCommand[];
    /** What to show after all the steps. */
    readonly note: string;
}

/**
 * Works out the commands that install what the layers need.
 *
 * @param plan - What to add.
 * @returns The commands, or none when `package.json` lists everything.
 */
async function installationFor(plan: IAdditionPlan): Promise<IInstallation> {
    const { packageManager } = plan.options;
    const needsOwn = plan.dependencies.some(([name]) => name === OWN_PACKAGE_NAME);
    // A checkout puts itself in package.json first, so it is not fetched from the registry.
    const local = needsOwn ? await localInstall() : { steps: [], note: '' };
    const packages = plan.dependencies.filter(
        ([name]) => name !== OWN_PACKAGE_NAME || local.steps.length === 0,
    );
    if (packages.length > 0) {
        const add = addExactCommand(packageManager, packages, plan.installFlags);
        return { commands: [...local.steps, add], note: local.note };
    }
    return local.steps.length > 0
        ? { commands: [...local.steps, [packageManager, 'install']], note: local.note }
        : { commands: [], note: '' };
}

/**
 * Refuses to install where that would change versions that the project chose.
 *
 * @param plan - What to add.
 * @throws {@link OptionsError} If `package.json` lists versions that this package does not support.
 */
function assertKeepsVersions(plan: IAdditionPlan): void {
    const { outdated } = plan;
    if (outdated.length === 0) {
        return;
    }
    throw new OptionsError(
        [
            '--install does not change versions that your package.json lists:',
            ...outdated.map(({ name, listed, needed }) => `  ${name} ${listed} (needs ${needed})`),
            'Nothing was written. Without --install, this prints the command that updates them.',
        ].join('\n'),
    );
}

/**
 * Says what was written, installs the packages if asked to, and prints the edits to make and the
 * commands that are left.
 *
 * @param plan - What was added.
 * @param installation - The commands that install the packages.
 * @param request - What the user typed.
 * @returns The process exit code, `1` when a command failed.
 */
async function finishAddition(
    plan: IAdditionPlan,
    installation: IInstallation,
    request: IInstallRequest,
): Promise<number> {
    const { commands, note } = installation;
    LOGGER.info(
        plan.files.length === 0
            ? 'No files were added.'
            : `Added ${plan.files.length} ${plan.files.length === 1 ? 'file' : 'files'} to ${plan.targetDir}\n${plan.files.map((file) => `  ${file.path}`).join('\n')}`,
    );
    const { left, problem } = request.isInstalling
        ? await runCommands(commands, plan.manifestDir)
        : { left: commands };
    // Packages and scripts belong to the `package.json`, wherever it is.
    const folder =
        plan.manifestDir === plan.targetDir
            ? request.directory
            : path.relative(process.cwd(), plan.manifestDir);
    const steps = [
        ...left.map((step) => commandText(step)),
        ...plan.scriptsToRun.map((name) => `${plan.options.packageManager} run ${name}`),
    ];
    if (steps.length > 0 && folder !== undefined && folder !== '') {
        steps.unshift(`cd ${shellQuote(folder)}`);
    }
    LOGGER.info(
        [
            '',
            manualEdits(plan),
            ...(steps.length === 0
                ? []
                : [`\nThen run:\n${steps.map((step) => `  ${step}`).join('\n')}`]),
            ...(note === '' ? [] : [note]),
        ].join('\n'),
    );
    return reportProblem(problem);
}

/**
 * Finds out what to add, and asks for the assistants if they are not named.
 *
 * @param values - What the flags say about assistants.
 * @param words - The positional arguments.
 * @returns What to add, and the directory as typed.
 * @throws {@link OptionsError} For wrong arguments.
 */
async function readAddition(
    values: Pick<ReturnType<typeof parseAddArgs>['values'], 'ai' | 'learning'>,
    words: readonly string[],
): Promise<Omit<IAddWords, 'ai'> & Pick<IAdditionRequest, 'ai'>> {
    const { ai: list, learning } = values;
    // `add --ai claude` says it all.
    const isNamed = list === undefined || words.includes(AI);
    const { ai, ...others } = readWords(isNamed ? words : [AI, ...words]);
    if (others.directory !== undefined) {
        await assertNotMistypedLayer(others.directory);
    }
    return {
        ...others,
        ai: await chooseAssistants({ list: list ?? (ai ? '' : undefined), learning }),
    };
}

/**
 * Runs `pw-booty-strap add`.
 *
 * @param argv - The arguments after `add`.
 * @param help - The text printed for `--help`.
 * @returns The process exit code, `0` on success and `1` when a step of `--install` failed.
 * @throws {@link OptionsError} For wrong arguments, or a directory that is not a project.
 * @throws {@link ConflictError} If a file of any layer already exists. Nothing is written.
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
    const { directory, ...addition } = await readAddition(values, positionals);
    const plan = await planAddition({
        ...addition,
        targetDir: path.resolve(directory ?? '.'),
        packageManager: values['package-manager'],
        url: values.url,
    });
    const isInstalling = values.install === true;
    if (isInstalling) {
        assertKeepsVersions(plan);
    }
    const installation = await installationFor(plan);
    if (values['dry-run'] === true) {
        LOGGER.info(
            [
                ...plan.files.map((file) => file.path),
                ...plan.notes.flat(),
                ...environmentNotes(plan),
            ].join('\n'),
        );
        if (isInstalling) {
            previewCommands(installation.commands);
        }
        return 0;
    }
    await writeFiles(plan);
    return finishAddition(plan, installation, { directory, isInstalling });
}
