// The command that writes the tests of a new page object, for the user to run next.

import { join } from 'node:path';
import { readManifest } from '../../lib/files/index.ts';
import { commandText } from '../../lib/process/index.ts';
import { isRecord } from '../../lib/values/index.ts';
import { packageManagerOf } from '../../scaffold/install/index.ts';
import { PACKAGE_MANAGER_COMMANDS } from '../../scaffold/options.ts';
import { UI_GENERATE } from '../../scaffold/templates.ts';

/**
 * The flags of `draft` that `generate-ui` needs too, to find the same pages.
 *
 * @internal
 */
export interface IGenerateFlags {
    /** The Playwright config, as typed. */
    readonly config?: string | undefined;
    /** The Playwright project, as typed. */
    readonly project?: string | undefined;
}

/**
 * Writes the command that generates the tests of the page objects.
 *
 * @param cwd - The project root.
 * @param flags - The flags that the user gave.
 * @returns The project's own script when it does exactly this. Otherwise `generate-ui` itself, because
 * package managers differ in how a script takes flags.
 *
 * @internal
 */
export function generateCommand(cwd: string, flags: IGenerateFlags): string {
    const manager = packageManagerOf(cwd);
    const given = (['config', 'project'] as const).flatMap((name) => {
        const value = flags[name];
        return value === undefined ? [] : [`--${name}`, value];
    });
    const scripts = readManifest(join(cwd, 'package.json'))?.['scripts'];
    const hasScript = isRecord(scripts) && scripts[UI_GENERATE.script] === UI_GENERATE.command;
    return commandText(
        hasScript && given.length === 0
            ? [manager, 'run', UI_GENERATE.script]
            : [
                  ...PACKAGE_MANAGER_COMMANDS[manager].exec.split(' '),
                  ...UI_GENERATE.command.split(' '),
                  ...given,
              ],
    );
}
