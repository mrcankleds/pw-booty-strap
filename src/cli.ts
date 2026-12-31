#!/usr/bin/env node
import { installBrowser } from './browsers/names.ts';
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import {
    BROWSERS,
    DEFAULT_BROWSERS,
    DEFAULT_PACKAGE_MANAGER,
    OptionsError,
    PACKAGE_MANAGER_COMMANDS,
    PACKAGE_MANAGERS,
    resolveOptions,
    type IScaffoldOptions,
} from './scaffold/options.ts';
import { runGenerate, type IPartCommands } from './generate-command.ts';
import { flagSuggestion, nearestMatch } from './lib/values/index.ts';
import { commandText, shellQuote } from './lib/process/index.ts';
import { enableVerbose, LOGGER } from './log/index.ts';
import {
    ConflictError,
    planProject,
    scaffoldProject,
    type IScaffoldResult,
} from './scaffold/scaffold.ts';
import { ASSISTANT_NAMES, chooseAssistants, withAiValue } from './scaffold/ai/index.ts';
import { runAdd } from './scaffold/add/index.ts';
import {
    previewCommands,
    reportProblem,
    runCommands,
    type IInstallRequest,
    type TCommand,
    localInstall,
} from './scaffold/install/index.ts';
import { generateScripts, ownManifest } from './scaffold/templates.ts';

/** Text printed by `--help`. Option names and choices come from the shared constants. */
const HELP = `Create a Playwright Test (@playwright/test) starter project.

Usage: pw-booty-strap [directory] [options]
       pw-booty-strap add <layers> [directory] [-p <pm>] [--url <address>] [--install] [--dry-run]
                      [--ai [list]] [--learning]
       pw-booty-strap generate [--offline] [--project <name>] [--verbose] [--config <path>]
       pw-booty-strap generate-api [--offline] [--verbose] [--config <path>]
       pw-booty-strap generate-ui [--project <name>] [--verbose] [--config <path>]
       pw-booty-strap draft <address...> [--links] [--name <name>] [--identity <name>]
                      [--language <name>] [--folder <path>] [--tests] [--base-url <url>]
                      [--browser <name>] [--storage-state <path>] [--config <path>]
       pw-booty-strap clean-up [--dry-run] [--config <path>]

add puts one or more layers (pom, api, auth), ESLint (lint), a GitHub Actions workflow (ci) or a skill
for AI assistants (ai) into an existing project (with a package.json there or above), as in "add pom api".
It writes only new files, with a Playwright config if there is none, and says what to install and what
to change.
generate writes everything that your Playwright config lists: first the API part, then the UI part.
generate-api is the first alone: a typed client for each API, and tests for its endpoints when the
config sets generateTests. generate-ui is the second: tests for your page objects.
draft writes first page objects from running pages, for you to edit, as in "draft /login /basket".
clean-up deletes what stopped test runs left behind.

Arguments:
  directory                 Where to create the project (default: current directory)

Options:
  -b, --browsers <list>     Comma-separated engines, channels or devices. Engines and channels: ${BROWSERS.join(', ')} (default: ${DEFAULT_BROWSERS.join(', ')})
  -p, --package-manager <pm>  One of: ${PACKAGE_MANAGERS.join(', ')} (default: the one running this, else ${DEFAULT_PACKAGE_MANAGER})
                            With add: the one whose lockfile the project has
  --url <address>           The site to test, such as https://staging.example.com: sets baseURL
                            With add: prints the setting if you have a config already
  --install                 Run the steps too: install the packages and browsers, then generate
                            With add: install the packages only
  --pom                     Add a page-object starter, with accessibility and Lighthouse checks and a ui:generate script
  --api                     Add typed OpenAPI support: an api setting, a schema folder and an api:generate script
  --auth                    Add token handling: identities and an example spec using pw-booty-strap/auth
  --lint                    Add ESLint, with rules that find mistakes such as a missing await
  --ai [list]               Add a skill that tells AI assistants how to use this package. Any of:
                            ${ASSISTANT_NAMES.join(', ')} (default: asks you)
  --learning                With --ai: the assistant explains its choices, and you write the assertions
  --verbose                 Print diagnostic detail to stderr (same as PW_BOOTY_STRAP_LOG=debug)
  -n, --dry-run             Check for conflicts and list the files that would be created, writing nothing
  -h, --help                Show this help
  --version                 Print the version

Existing files are never overwritten.
`;

/** The flags of the main command. */
const OPTIONS = {
    browsers: { type: 'string', short: 'b' },
    'package-manager': { type: 'string', short: 'p' },
    url: { type: 'string' },
    install: { type: 'boolean' },
    pom: { type: 'boolean' },
    api: { type: 'boolean' },
    auth: { type: 'boolean' },
    lint: { type: 'boolean' },
    ai: { type: 'string' },
    learning: { type: 'boolean' },
    'dry-run': { type: 'boolean', short: 'n' },
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean' },
} as const satisfies ParseArgsOptionsConfig;

/** The subcommands, each dispatched on the first argument. Typos of them are rejected. */
const COMMANDS = ['generate', 'generate-api', 'generate-ui', 'draft', 'clean-up', 'add'] as const;

/** How to create a project, for words that other tools use to do so. */
const FOLDER_NAME_HINT = 'To create a project, run pw-booty-strap with just a folder name.';

/** Words that are never taken as a folder name, each with what was probably meant. */
const RESERVED_WORDS: ReadonlyMap<string, string> = new Map([
    ['help', 'Did you mean --help?'],
    ['version', 'Did you mean --version?'],
    ['clean', 'Did you mean clean-up?'],
    ['cleanup', 'Did you mean clean-up?'],
    ['install', 'Did you mean --install?'],
    ['init', FOLDER_NAME_HINT],
    ['create', FOLDER_NAME_HINT],
    ['new', FOLDER_NAME_HINT],
]);

/**
 * Rejects a directory argument that looks like a command, so that a mistyped command does not
 * create a folder.
 *
 * @param word - The directory argument as typed. Anything containing a path separator, such as
 * `./help`, is always a folder.
 * @throws {@link OptionsError} If the word is reserved, or is a command or a near-miss of one.
 */
function assertNotCommand(word: string): void {
    if (/[/\\]/u.test(word)) {
        return;
    }
    let hint = RESERVED_WORDS.get(word);
    if (hint === undefined) {
        const command = nearestMatch(word, COMMANDS);
        if (command === undefined) {
            return;
        }
        hint =
            command === word
                ? `${command} must come first, before any option.`
                : `Did you mean ${command}?`;
    }
    throw new OptionsError(
        `"${word}" is not taken as a folder name. ${hint}\nTo use it as a folder, write ./${word}`,
    );
}

/**
 * Parses the arguments of the main command.
 *
 * @param argv - Arguments without the runtime and script path.
 * @returns The flag values and positionals.
 * @throws {@link OptionsError} If the first argument is a mistyped command, or an unknown flag is
 * close to a known one.
 * @throws `TypeError` For any other usage mistake that `parseArgs` reports.
 */
function parseMainArgs(argv: readonly string[]) {
    try {
        return parseArgs({
            args: [...withAiValue(argv)],
            allowPositionals: true,
            options: OPTIONS,
        });
    } catch (error: unknown) {
        // A mistyped command is usually followed by that command's own flags, so report it first.
        const [first] = argv;
        if (first !== undefined && !first.startsWith('-')) {
            assertNotCommand(first);
        }
        const suggestion = flagSuggestion(argv, Object.keys(OPTIONS));
        if (suggestion !== undefined) {
            throw new OptionsError(`${suggestion}\nRun with --help for usage.`);
        }
        throw error;
    }
}

/** Error codes for file system failures that the user can fix, so no stack trace is needed. */
const EXPECTED_FS_ERROR_CODES: ReadonlySet<string> = new Set([
    'EACCES',
    'ENOTDIR',
    'EEXIST',
    'ENAMETOOLONG',
    'ENOSPC',
    'EPERM',
    'EROFS',
]);

/**
 * Checks whether an error is a file system failure that the user can act on.
 *
 * @param error - The caught value.
 * @returns `true` for an `Error` whose `code` is one of {@link EXPECTED_FS_ERROR_CODES}.
 */
const isExpectedFsError = (error: unknown): error is Error =>
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    EXPECTED_FS_ERROR_CODES.has(error.code);

/**
 * Lists the commands that install a new project and generate its files.
 *
 * @param options - The options the project is created with.
 * @param local - The commands that install this package from a checkout.
 * @returns The commands, to run in the project.
 */
function installCommands(
    options: IScaffoldOptions,
    local: readonly TCommand[],
): readonly TCommand[] {
    const { packageManager, browsers } = options;
    const { install, exec } = PACKAGE_MANAGER_COMMANDS[packageManager];
    return [
        ...local,
        install.split(' '),
        [...exec.split(' '), 'playwright', 'install', ...new Set(browsers.map(installBrowser))],
        ...generateScripts(options)
            .slice(0, 1)
            .map(([name]) => [packageManager, 'run', name]),
    ];
}

/**
 * Says what was created, runs the commands that get the new project ready if asked to, and prints
 * those that are left.
 *
 * @param options - The options the project was created with.
 * @param result - What {@link scaffoldProject} wrote.
 * @param request - What the user typed.
 * @returns The process exit code, `1` when a command failed.
 */
async function finishProject(
    options: IScaffoldOptions,
    result: IScaffoldResult,
    request: IInstallRequest,
): Promise<number> {
    const { directory, isInstalling } = request;
    const local = await localInstall();
    const commands = installCommands(options, local.steps);
    LOGGER.info(`Created ${result.files.length} files in ${result.targetDir}`);
    const { left, problem } = isInstalling
        ? await runCommands(commands, result.targetDir)
        : { left: commands };
    const steps = [
        // Only suggest `cd` when a directory was given; shellQuote protects spaces and shell metacharacters.
        ...(directory === undefined ? [] : [`cd ${shellQuote(directory)}`]),
        ...[...left, [options.packageManager, 'run', 'test']].map((step) => commandText(step)),
    ];
    LOGGER.info(`\nNext steps:\n${steps.map((step) => `  ${step}`).join('\n')}\n${local.note}`);
    return reportProblem(problem);
}

/**
 * Lists the files that a new project would get and, with `--install`, the commands that would run.
 *
 * @param options - The options of the project.
 * @param isInstalling - Whether to install.
 * @returns A promise that settles once they are printed.
 * @throws {@link ConflictError} If a file already exists.
 */
async function previewProject(options: IScaffoldOptions, isInstalling: boolean): Promise<void> {
    const { files } = await planProject(options);
    LOGGER.info(files.map((file) => file.path).join('\n'));
    if (isInstalling) {
        previewCommands(installCommands(options, (await localInstall()).steps));
    }
}

/**
 * Whether an argument is the name of a subcommand.
 *
 * @param word - The first argument.
 * @returns `true` for one of {@link COMMANDS}.
 */
function isCommand(word: string): word is (typeof COMMANDS)[number] {
    return COMMANDS.some((command) => command === word);
}

/**
 * The commands that generate files. They are imported lazily, because that for APIs needs packages
 * that only API projects have.
 */
const GENERATORS: IPartCommands = {
    api: async (argv, cwd) => (await import('./api/generate/command.ts')).runGenerateApi(argv, cwd),
    ui: async (argv, cwd) => (await import('./ui/command.ts')).runGenerateUi(argv, cwd),
};

/**
 * Runs a subcommand.
 *
 * @param command - The subcommand.
 * @param argv - The arguments after it.
 * @returns The process exit code.
 */
async function runCommand(
    command: (typeof COMMANDS)[number],
    argv: readonly string[],
): Promise<number> {
    switch (command) {
        case 'generate':
            return runGenerate(argv, GENERATORS);
        case 'generate-api':
            return GENERATORS.api(argv);
        case 'generate-ui':
            return GENERATORS.ui(argv);
        case 'draft':
            return (await import('./ui/draft/command.ts')).runDraft(argv);
        case 'clean-up': {
            const { runCleanUp } = await import('./api/clean-up-command.ts');
            return runCleanUp(argv);
        }
        case 'add':
            return runAdd(argv, HELP);
    }
}

/**
 * Runs the command line interface.
 *
 * @param argv - Arguments without the runtime and script path.
 * @returns The process exit code: `0` on success, `1` when a step of `--install` failed and `2` for
 * usage errors.
 */
async function main(argv: readonly string[]): Promise<number> {
    const [first = '', ...rest] = argv;
    if (isCommand(first)) {
        return runCommand(first, rest);
    }
    const { values, positionals } = parseMainArgs(argv);

    if (values.verbose === true) {
        enableVerbose();
    }

    if (values.help === true) {
        LOGGER.info(HELP);
        return 0;
    }
    if (values.version === true) {
        LOGGER.info((await ownManifest()).version);
        return 0;
    }
    const [directory] = positionals;
    if (directory !== undefined) {
        assertNotCommand(directory);
    }
    if (positionals.length > 1) {
        LOGGER.error(`Expected at most one directory, got ${positionals.length}.`);
        return 2;
    }

    const options = resolveOptions({
        targetDir: directory ?? '.',
        browsers: values.browsers,
        packageManager: values['package-manager'],
        url: values.url,
        pom: values.pom,
        api: values.api,
        auth: values.auth,
        lint: values.lint,
        ai: await chooseAssistants({ list: values.ai, learning: values.learning }),
    });
    const isInstalling = values.install === true;
    if (values['dry-run'] === true) {
        await previewProject(options, isInstalling);
        return 0;
    }
    const result = await scaffoldProject(options);
    return finishProject(options, result, { directory, isInstalling });
}

try {
    // Set exitCode instead of calling process.exit() so that stdout and stderr flush fully.
    process.exitCode = await main(process.argv.slice(2));
} catch (error: unknown) {
    if (error instanceof OptionsError || error instanceof ConflictError) {
        LOGGER.error(error.message);
        process.exitCode = 2;
    } else if (error instanceof TypeError && 'code' in error) {
        // parseArgs reports usage mistakes, such as an unknown flag or a missing value, as
        // TypeErrors carrying an ERR_PARSE_ARGS_* code.
        LOGGER.error(`${error.message}\nRun with --help for usage.`);
        process.exitCode = 2;
    } else if (isExpectedFsError(error)) {
        // Permissions, a file in the way, a full or read-only disk: explain it without a stack.
        LOGGER.error(
            `Could not write the project: ${error.message}. Check the path and its permissions, then try again.`,
        );
        process.exitCode = 1;
    } else {
        // Unexpected failure: rethrow so that the stack trace is shown and the exit code is non-zero.
        throw error;
    }
}
