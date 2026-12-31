// The scripts that an addition needs in `package.json`.

import path from 'node:path';
import { PLAYWRIGHT_CONFIG_NAMES } from '../../../lib/settings/index.ts';
import type { IScaffoldOptions } from '../../options.ts';
import { GENERATE_ALL_SCRIPT, generateScripts } from '../../templates.ts';
import type { IAdditionPlan } from '../add.ts';
import { slashed, type IExistingProject } from './existing-project.ts';
import { entriesOf } from './listed-packages.ts';

/** The scripts to add, and the names of those to run. */
type TScripts = Pick<IAdditionPlan, 'scripts' | 'scriptsToRun'>;

/**
 * Quotes a path in a script, if it needs it.
 *
 * @param file - The path.
 * @returns The path, in double quotes if necessary, because a script also has to run in the Windows
 * shell.
 */
const quoted = (file: string): string => (/^[\w@./-]+$/u.test(file) ? file : `"${file}"`);

/**
 * Writes the start of a script that enters the project's folder.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param manifestDir - The folder of its `package.json`.
 * @returns The command and `&&`, or nothing for a project with a `package.json` of its own.
 */
function enterFolder(targetDir: string, manifestDir: string): string {
    const folder = slashed(path.relative(manifestDir, targetDir));
    return folder === '' ? '' : `cd ${quoted(folder)} && `;
}

/**
 * Finds the config that a command has to name.
 *
 * @param config - The project's config, relative to its folder, or `undefined` for a new one.
 * @returns It, or `undefined` if Playwright finds it without being told.
 *
 * @internal
 */
export function ownConfig(config: string | undefined): string | undefined {
    const names: readonly (string | undefined)[] = PLAYWRIGHT_CONFIG_NAMES;
    return config === '' || names.includes(config) ? undefined : config;
}

/**
 * Works out the scripts that the layers need.
 *
 * @param options - The options that the files are rendered with.
 * @param project - The project's `package.json`.
 * @param config - The project's config, or `undefined` for a new one.
 * @returns The scripts to add, and the names of those to run. In a `package.json` above the project, a
 * script goes to the project's folder first, and one whose name is taken gets the folder's name too.
 *
 * @internal
 */
export function scriptsFor(
    options: IScaffoldOptions,
    project: IExistingProject,
    config: string | undefined,
): TScripts {
    const { targetDir } = options;
    const { manifest, manifestDir } = project;
    const ownName = ownConfig(config);
    const flag = ownName === undefined ? '' : ` --config ${ownName}`;
    const listed = new Map(entriesOf(manifest, 'scripts'));
    const enter = enterFolder(targetDir, manifestDir);
    const wanted = generateScripts(options).flatMap(([name, starterCommand]) => {
        const command = `${enter}${starterCommand}${flag}`;
        const isTaken = listed.has(name) && listed.get(name) !== command;
        if (isTaken && enter === '' && name === GENERATE_ALL_SCRIPT) {
            // Other tools, such as Prisma, use this name too. The scripts of the parts do the same.
            return [];
        }
        const isTakenAbove = isTaken && enter !== '';
        return [[isTakenAbove ? `${name}:${path.basename(targetDir)}` : name, command] as const];
    });
    const names = wanted.map(([name]) => name);
    const all = names.find((name) => name.startsWith(GENERATE_ALL_SCRIPT));
    return {
        scripts: wanted.filter(([name]) => !listed.has(name)),
        scriptsToRun: all === undefined ? names : [all],
    };
}

/**
 * Works out the script that runs ESLint.
 *
 * @param targetDir - Absolute path of the project directory.
 * @param project - The project's `package.json`.
 * @param folder - The folder to check, from `targetDir`. An app has files that ESLint cannot read, so
 * the whole project is only checked when it is all tests.
 * @returns The script, named `lint` unless another script has that name.
 *
 * @internal
 */
export function lintScript(targetDir: string, project: IExistingProject, folder: string): TScripts {
    const { manifest, manifestDir } = project;
    const enter = enterFolder(targetDir, manifestDir);
    const command = `${enter}eslint ${quoted(folder)}`;
    const listed = new Map(entriesOf(manifest, 'scripts'));
    const isTaken = listed.has('lint') && listed.get('lint') !== command;
    const name = isTaken ? `lint:${enter === '' ? 'tests' : path.basename(targetDir)}` : 'lint';
    return {
        scripts: listed.has(name) ? [] : [[name, command]],
        scriptsToRun: [name],
    };
}
