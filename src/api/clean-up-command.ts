// The `clean-up` command: deletes what earlier test runs left behind.
//
// Choice: it starts Playwright on a generated file. The generated client and the identities are
// TypeScript that imports other files as `.js`, which Node cannot load by itself.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ParseArgsOptionsConfig } from 'node:util';
import { CLEAN_UP_ENV, CLEAN_UP_FILE } from '../lib/api-files.ts';
import { runCommand } from '../lib/command.ts';
import { runPlaywright } from '../lib/run-playwright.ts';
import { findConfigFile, loadApiSettings } from '../generate/index.ts';

/**
 * Text printed by `clean-up --help`.
 *
 * @internal
 */
const CLEAN_UP_HELP = `Delete what earlier test runs created and could not delete, because they were stopped.

Usage: pw-booty-strap clean-up [options]

Options:
  -n, --dry-run     List what is left, deleting nothing
  --config <path>   Playwright config with your APIs (default: playwright.config.ts)
  -h, --help        Show this help

Only deletes what tests recorded in playwright/.clean-up/. Needs \`cleanUp\` in your apiOptions.
`;

/**
 * The flags of `clean-up`.
 *
 * @internal
 */
const OPTIONS = {
    'dry-run': { type: 'boolean', short: 'n' },
    config: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/**
 * Checks that the project has clean-up, then runs it.
 *
 * @param configFile - The Playwright config, relative to `cwd` unless absolute.
 * @param listOnly - Whether to only list what is left.
 * @param cwd - The project root.
 * @returns The process exit code.
 * @throws An `Error` when the config is unsuitable or the generated file is missing.
 */
async function cleanUp(configFile: string, listOnly: boolean, cwd: string): Promise<number> {
    const loaded = await loadApiSettings(configFile, cwd);
    // Imported here, not at the top: it needs Zod, which a project without API testing may lack.
    const { parseApiSettings } = await import('./config.ts');
    const settings = parseApiSettings(loaded.settings, configFile);
    if (settings.cleanUp === false) {
        throw new Error(
            `Clean-up is off. Add \`apiOptions: { cleanUp: true }\` to ${configFile}, then run \`pw-booty-strap generate-api\`.`,
        );
    }
    if (!existsSync(resolve(cwd, settings.output, CLEAN_UP_FILE))) {
        throw new Error(
            `${join(settings.output, CLEAN_UP_FILE)} is missing. Run \`pw-booty-strap generate-api\` first.`,
        );
    }
    const env = { [CLEAN_UP_ENV]: listOnly ? 'list' : 'remove' };
    return (await runPlaywright({ configFile, cwd, env })).code;
}

/**
 * Runs `clean-up`.
 *
 * @param argv - The arguments after the subcommand name.
 * @param cwd - The project root. Defaults to the current directory.
 * @returns The process exit code: `0` when nothing is left, `1` when something may be, and `2` for
 *   usage errors.
 *
 * @internal
 */
export async function runCleanUp(
    argv: readonly string[],
    cwd: string = process.cwd(),
): Promise<number> {
    return runCommand(argv, {
        options: OPTIONS,
        help: CLEAN_UP_HELP,
        run: async ({ config, 'dry-run': listOnly = false }) =>
            cleanUp(config ?? findConfigFile(cwd), listOnly, cwd),
    });
}
