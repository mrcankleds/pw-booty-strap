// What `add` leaves to the user, as numbered steps. `--dry-run` prints the same steps.

import path from 'node:path';
import { commandText, shellQuote } from '../../lib/process/index.ts';
import { listOf } from '../../lib/values/index.ts';
import {
    apiConfigLines,
    CONFIG_IMPORTS,
    identitiesLines,
    siteAddressLines,
    uiConfigLines,
} from '../config-settings.ts';
import type { TCommand } from '../install/index.ts';
import { PACKAGE_MANAGER_COMMANDS, type IScaffoldOptions } from '../options.ts';
import type { IAdditionPlan } from './add.ts';
import { slashed } from './project/index.ts';

/** The part of the guide that says which `test` a spec imports. */
const TEST_GUIDE =
    'https://github.com/mrcankleds/pw-booty-strap/blob/main/docs/existing-projects.md#the-test-to-import';

/** One thing to do. */
interface IStep {
    /** What to do. */
    readonly title: string;
    /** The lines to copy, and what to know about them. A blank line goes between two texts. */
    readonly texts: readonly string[];
}

/**
 * Puts lines together, without those that do not apply.
 *
 * @param entries - The lines, as for {@link listOf}.
 * @returns The text.
 */
const linesOf = (...entries: readonly (string | readonly string[] | false)[]): string =>
    listOf(...entries).join('\n');

/**
 * Tells whether an addition has page objects, an API or sign-in, and not only extras such as ESLint.
 *
 * @param options - The options the files are rendered with.
 * @returns `true` with at least one layer.
 */
const hasLayer = (options: IScaffoldOptions): boolean => options.api || options.auth || options.pom;

/**
 * Writes the command that enters a folder.
 *
 * @param from - The absolute folder that the user is in.
 * @param to - The absolute folder to enter.
 * @returns The command, or none when the user is there.
 */
function enter(from: string, to: string): readonly string[] {
    const folder = slashed(path.relative(from, to));
    return folder === '' ? [] : [`  cd ${shellQuote(folder)}`];
}

/**
 * Writes what belongs under `use` in a config that the project already has.
 *
 * @param options - The options the files are rendered with.
 * @returns The lines under a heading, or `false` when nothing does.
 */
function useText(options: IScaffoldOptions): string | false {
    const { api, auth, url } = options;
    const lines = listOf(
        url !== undefined && siteAddressLines(url),
        (api || auth) && "    trace: 'off', // a trace can store tokens",
    );
    const place = url === undefined ? '' : ', in place of any baseURL there';
    return lines.length > 0 && linesOf(`  // In its \`use\`${place}.`, lines);
}

/**
 * Writes the settings for a config that the project already has.
 *
 * @param plan - What is added, at least one layer.
 * @returns The texts, one for each place in the config.
 */
function configTexts(plan: IAdditionPlan): readonly string[] {
    const { hasIdentities, options } = plan;
    const { api, auth, pom, testsDir } = options;
    // With the `api` layer, its own settings name the identities.
    const identities = api ? [] : identitiesLines(testsDir);
    return listOf(
        (api || pom) &&
            linesOf(
                "  // At the top. Remove defineConfig from your own import of '@playwright/test'.",
                CONFIG_IMPORTS.map((line) => `  ${line}`),
            ),
        linesOf(
            '  // In its settings, beside testDir.',
            (api || auth) && "  reporter: 'list', // the HTML report can store tokens",
            api && apiConfigLines(testsDir, hasIdentities),
            uiConfigLines(options),
        ),
        useText(options),
        auth &&
            identities.length > 0 &&
            linesOf('  // In its `apiOptions`, if it lists APIs.', identities),
    );
}

/**
 * Lists the edits to make to a Playwright config that the project already has.
 *
 * @param plan - What is added.
 * @returns The step, or `undefined` when the config stays as it is.
 */
function configStep(plan: IAdditionPlan): IStep | undefined {
    const { createsConfig, folderProblem, options } = plan;
    if (createsConfig || !hasLayer(options)) {
        return undefined;
    }
    return {
        title: 'In your Playwright config, keep your own settings and add these:',
        texts: listOf(
            configTexts(plan),
            folderProblem !== undefined &&
                linesOf(
                    `  ${folderProblem}`,
                    `  Playwright only runs the new specs if your testDir includes ${options.testsDir}/.`,
                ),
        ),
    };
}

/**
 * Lists what to add to the environment files that the project already has, by name only.
 *
 * @param plan - What is added.
 * @returns A step for each file that needs one.
 */
function environmentSteps(plan: IAdditionPlan): readonly IStep[] {
    const names = listOf(
        'BASE_URL',
        'BROWSERS',
        'CI',
        plan.options.auth && 'EXAMPLE_CLIENT_SECRET',
    );
    return plan.keptEnv
        .filter((file) => file !== '.env')
        .map((file) =>
            file === '.env.example'
                ? {
                      title: `Add to ${file}, if missing:`,
                      texts: [linesOf(names.map((name) => `  ${name}=`))],
                  }
                : {
                      title: `Define BASE_URL and BROWSERS in ${file}, if you want them there.`,
                      texts: [],
                  },
        );
}

/**
 * Writes the command that runs the new specs.
 *
 * @param plan - What is added.
 * @returns The command, or `undefined` without specs, or when Playwright would not find them because
 * they are outside its `testDir`.
 */
function specCommand(plan: IAdditionPlan): string | undefined {
    const { files, folderProblem, options, ownConfig } = plan;
    const specs = files
        .map((file) => path.posix.basename(file.path))
        .filter((name) => name.endsWith('.spec.ts'));
    const { exec } = PACKAGE_MANAGER_COMMANDS[options.packageManager];
    const config = ownConfig === undefined ? [] : ['--config', ownConfig];
    return specs.length === 0 || folderProblem !== undefined
        ? undefined
        : commandText([...exec.split(' '), 'playwright', 'test', ...specs, ...config]);
}

/**
 * Lists the commands that generate, check and run what was added.
 *
 * @param plan - What is added.
 * @param from - The absolute folder that the user is in by then.
 * @returns The step, or `undefined` when there is nothing to run.
 */
function runStep(plan: IAdditionPlan, from: string): IStep | undefined {
    const { commandsToRun, createsConfig, manifestDir, options, targetDir } = plan;
    const { exec } = PACKAGE_MANAGER_COMMANDS[options.packageManager];
    const test = specCommand(plan);
    const hasCommands = commandsToRun.length > 0;
    if (!hasCommands && test === undefined) {
        return undefined;
    }
    const commands = linesOf(
        hasCommands && [
            ...enter(from, manifestDir),
            ...commandsToRun.map((command) => `  ${command}`),
        ],
        test !== undefined && [...enter(hasCommands ? manifestDir : from, targetDir), `  ${test}`],
    );
    const help = linesOf(
        hasLayer(options) && `  If a browser is missing, first run: ${exec} playwright install`,
        test !== undefined &&
            !createsConfig &&
            '  If Playwright finds no tests, rename the new specs to fit the testMatch of your config.',
    );
    return { title: 'Then run:', texts: listOf(commands, help !== '' && help) };
}

/**
 * Lists everything to do, in the order to do it.
 *
 * @param plan - What is added.
 * @param install - The commands that still have to run to install the packages.
 * @returns The steps.
 */
function stepsFor(plan: IAdditionPlan, install: readonly TCommand[]): readonly IStep[] {
    const { edits, ignored, manifestDir, scripts } = plan;
    const here = process.cwd();
    return listOf<IStep>(
        install.length > 0 && {
            title: 'Install the packages:',
            texts: [
                linesOf(
                    enter(here, manifestDir),
                    install.map((step) => `  ${commandText(step)}`),
                ),
            ],
        },
        scripts.length > 0 && {
            title: 'Add to "scripts" in package.json:',
            texts: [
                linesOf(
                    scripts.map(([name, command]) => `  "${name}": ${JSON.stringify(command)},`),
                ),
            ],
        },
        ignored.length > 0 && {
            title: 'Add to .gitignore, before these hold passwords or tokens:',
            texts: [linesOf(ignored.map((line) => `  ${line}`))],
        },
        environmentSteps(plan),
        configStep(plan),
        edits.map(([title = '', ...lines]) => ({ title, texts: [linesOf(lines)] })),
        runStep(plan, install.length > 0 ? manifestDir : here),
    );
}

/**
 * Lists what to know before the first step.
 *
 * @param plan - What is added.
 * @returns The texts.
 */
function warnings(plan: IAdditionPlan): readonly string[] {
    const { dependencies, ignored, manifestDir, outdated, scripts, targetDir } = plan;
    // A workflow asks for no changes there.
    const changesManifest = [dependencies, scripts, ignored].some(({ length }) => length > 0);
    return listOf(
        manifestDir !== targetDir &&
            changesManifest &&
            linesOf(
                'This project has no package.json of its own, so it uses the one above it.',
                'Make the changes to package.json and .gitignore below in this folder:',
                `  ${manifestDir}`,
            ),
        outdated.length > 0 &&
            linesOf(
                'Your package.json lists older or different versions than you need here:',
                outdated.map(({ name, listed, needed }) => `  ${name} ${listed} (needs ${needed})`),
                'The install command below changes them. Commit your work first.',
            ),
    );
}

/**
 * Lists what is good to know, but needs no change now.
 *
 * @param plan - What is added.
 * @param installNote - What to know about the installed packages, or an empty text.
 * @returns The texts.
 */
function remarks(plan: IAdditionPlan, installNote: string): readonly string[] {
    const { createsConfig, keptEnv, notes, options } = plan;
    const usesOurConfig = options.api || options.pom;
    return listOf(
        createsConfig &&
            linesOf(
                'Your project had no Playwright config, so playwright.config.ts is new.',
                'It runs the tests in tests/. If yours are elsewhere, change its testDir.',
            ),
        !createsConfig &&
            usesOurConfig &&
            linesOf(
                'To choose browsers in your environment module, import its ENV in your config and set browsers: ENV.BROWSERS.',
                'That adds a project for each browser. First remove your own projects with the same names, but keep the settings that you need.',
            ),
        keptEnv.includes('.env') &&
            'Your .env is only read once your Playwright config imports an environment module that loads it.',
        usesOurConfig && `Which \`test\` to import in your own specs: ${TEST_GUIDE}`,
        notes.map((lines) => linesOf(lines)),
        installNote !== '' && installNote.trim(),
    );
}

/**
 * Writes what is left to do after an addition.
 *
 * @param plan - What is added.
 * @param install - The commands that still have to run to install the packages.
 * @param installNote - What to know about the installed packages, or an empty text.
 * @returns The text: warnings, numbered steps, and what is good to know.
 *
 * @internal
 */
export function checklist(
    plan: IAdditionPlan,
    install: readonly TCommand[],
    installNote: string,
): string {
    const steps = stepsFor(plan, install).map(({ title, texts }, index) =>
        linesOf(`${String(index + 1)}. ${title}`, texts.length > 0 && texts.join('\n\n')),
    );
    const known = remarks(plan, installNote).map((text) => `- ${text.replaceAll('\n', '\n  ')}`);
    return listOf(warnings(plan), steps, known.length > 0 && linesOf('Good to know:', known)).join(
        '\n\n',
    );
}
