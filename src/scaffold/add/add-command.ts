// The `add` subcommand: parses its arguments, adds the layers and says what is left to do.

import path from 'node:path';
import type { ParseArgsOptionsConfig } from 'node:util';
import { listOf, nearestMatch } from '../../lib/values/index.ts';
import { COMMON_OPTIONS, startCommand, type TFlags } from '../../lib/process/index.ts';
import { LOGGER } from '../../log/index.ts';
import { chooseAssistants, withAiValue } from '../ai/index.ts';
import { planAddition, type IAdditionPlan, type IAdditionRequest } from './add.ts';
import { checklist } from './checklist.ts';
import {
    previewCommands,
    reportProblem,
    runCommands,
    type TCommand,
    localInstall,
    addExactCommand,
} from '../install/index.ts';
import { OptionsError } from '../options.ts';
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
    ...COMMON_OPTIONS,
} as const satisfies ParseArgsOptionsConfig;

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

/** What the flags say to do with an addition. */
interface IAddRequest {
    /** Whether to install the packages. */
    readonly isInstalling: boolean;
    /** Whether to only say what would happen. */
    readonly isPreview: boolean;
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
 * Says which files are new, and which of the project's own stay as they are.
 *
 * @param plan - What is added.
 * @param isPreview - Whether nothing is written.
 * @returns The text.
 */
function filesText(plan: IAdditionPlan, isPreview: boolean): string {
    const { files, keptEnv, targetDir } = plan;
    const count = `${String(files.length)} ${files.length === 1 ? 'file' : 'files'}`;
    return listOf(
        files.length === 0
            ? `No files ${isPreview ? 'would be' : 'were'} added.`
            : `${isPreview ? 'Would add' : 'Added'} ${count} to ${targetDir}`,
        files.map((file) => `  ${file.path}`),
        keptEnv.length > 0 && `Left as you have them: ${keptEnv.join(', ')}`,
    ).join('\n');
}

/**
 * Installs the packages if asked to, or only shows how.
 *
 * @param plan - What is added.
 * @param commands - The commands that install the packages.
 * @param request - What the flags say.
 * @returns The commands that are left to the user, and what went wrong, if anything.
 */
async function install(
    plan: IAdditionPlan,
    commands: readonly TCommand[],
    request: IAddRequest,
): ReturnType<typeof runCommands> {
    const { isInstalling, isPreview } = request;
    if (!isInstalling) {
        return { left: commands };
    }
    if (isPreview) {
        previewCommands(commands);
        return { left: [] };
    }
    return runCommands(commands, plan.manifestDir);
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
    values: Pick<TFlags<typeof ADD_OPTIONS>, 'ai' | 'learning'>,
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
 * Adds what the arguments ask for, or says what that would do.
 *
 * @param values - The flags.
 * @param positionals - What to add, and the directory if any.
 * @returns The process exit code, `0` on success and `1` when a step of `--install` failed.
 * @throws {@link OptionsError} For wrong arguments, or a directory that is not a project.
 * @throws {@link ConflictError} If a file of any layer already exists. Nothing is written.
 */
async function addToProject(
    values: TFlags<typeof ADD_OPTIONS>,
    positionals: readonly string[],
): Promise<number> {
    const { directory, ...addition } = await readAddition(values, positionals);
    const plan = await planAddition({
        ...addition,
        targetDir: path.resolve(directory ?? '.'),
        packageManager: values['package-manager'],
        url: values.url,
    });
    const isInstalling = values.install === true;
    const isPreview = values['dry-run'] === true;
    if (isInstalling) {
        assertKeepsVersions(plan);
    }
    const { commands, note } = await installationFor(plan);
    if (!isPreview) {
        await writeFiles(plan);
    }
    LOGGER.info(filesText(plan, isPreview));
    const { left, problem } = await install(plan, commands, { isInstalling, isPreview });
    LOGGER.info(`\n${checklist(plan, left, note)}`);
    return reportProblem(problem);
}

/**
 * Runs `pw-booty-strap add`.
 *
 * @param argv - The arguments after `add`.
 * @param help - The text printed for `--help`.
 * @returns The process exit code: `0` on success, `1` when a step of `--install` failed and `2` for
 * flags that cannot be read.
 * @throws {@link OptionsError} For wrong arguments, or a directory that is not a project.
 * @throws {@link ConflictError} If a file of any layer already exists. Nothing is written.
 *
 * @internal
 */
export async function runAdd(argv: readonly string[], help: string): Promise<number> {
    return startCommand(withAiValue(argv), {
        options: ADD_OPTIONS,
        help,
        allowPositionals: true,
        run: addToProject,
    });
}
