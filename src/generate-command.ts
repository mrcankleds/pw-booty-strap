// The `generate` command: writes the typed API clients, then the UI tests, for whatever the config
// lists. Each part is the command of its own name, so both report and fail in the same way.

import type { ParseArgsOptionsConfig } from 'node:util';
import { assertGenerationRuntime, findConfigFile, loadUsedParts } from './generate/index.ts';
import { runCommand } from './lib/process/index.ts';
import { LOGGER } from './log/index.ts';

/** Text printed by `generate --help`. */
const GENERATE_HELP = `Generate everything that your Playwright config lists: typed clients for \`api\`, with tests when
\`generateTests\` is on, then tests for the page objects of \`ui\`.

Usage: pw-booty-strap generate [options]

Options:
  --config <path>   Playwright config (default: playwright.config.*)
  --offline         Use the saved schema snapshots instead of downloading
  --project <name>  Playwright project to open pages in (default: the first that runs @ui tests)
  --verbose         Print diagnostic detail to stderr (same as PW_BOOTY_STRAP_LOG=debug)
  -h, --help        Show this help

A part that the config does not list is skipped. If the API part fails, the UI part does not run.
Pages are opened to see what is on them, so start your site first unless the config has a \`webServer\`.
To run one part alone, use generate-api or generate-ui.
`;

/** The flags of `generate`. */
const OPTIONS = {
    config: { type: 'string' },
    offline: { type: 'boolean' },
    project: { type: 'string' },
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/** Runs the command of one part, and gives its exit code. */
type TRunPart = (argv: readonly string[], cwd?: string) => Promise<number>;

/**
 * The commands that `generate` runs.
 *
 * @internal
 */
export interface IPartCommands {
    /** `generate-api`. */
    readonly api: TRunPart;
    /** `generate-ui`. */
    readonly ui: TRunPart;
}

/**
 * Runs `generate`.
 *
 * @param argv - The arguments after the subcommand name.
 * @param commands - The commands of the two parts.
 * @param cwd - The project root. Defaults to the current directory.
 * @returns The process exit code: `0` on success, `2` for usage errors, and otherwise that of the
 * part that failed.
 *
 * @internal
 */
export async function runGenerate(
    argv: readonly string[],
    commands: IPartCommands,
    cwd: string = process.cwd(),
): Promise<number> {
    return runCommand(argv, {
        options: OPTIONS,
        help: GENERATE_HELP,
        run: async ({ config = findConfigFile(cwd), offline = false, project }) => {
            assertGenerationRuntime();
            const uses = await loadUsedParts(config, cwd);
            // With `=`, so that a value may start with a dash.
            const shared = [`--config=${config}`];
            if (uses.api) {
                const flags = [...shared, ...(offline ? ['--offline'] : [])];
                const code = await commands.api(flags, cwd);
                if (code !== 0) {
                    if (uses.ui) {
                        LOGGER.error('No UI tests were written, because the API part failed.');
                    }
                    return code;
                }
            } else {
                LOGGER.info(`Skipped the API client: ${config} has no \`api\`.\n`);
            }
            if (!uses.ui) {
                LOGGER.info(`Skipped the UI tests: ${config} has no \`ui\`.`);
                return 0;
            }
            return commands.ui(
                [...shared, ...(project === undefined ? [] : [`--project=${project}`])],
                cwd,
            );
        },
    });
}
