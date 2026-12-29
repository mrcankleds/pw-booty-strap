// The `generate-ui` command: parses its flags, runs the generator and reports the result.

import type { ParseArgsOptionsConfig } from 'node:util';
import { assertGenerationRuntime, findConfigFile } from '../generate/index.ts';
import { changesReport, logWarnings, runCommand } from '../lib/process/index.ts';
import { LOGGER } from '../log/index.ts';
import { generateUi } from './generate-ui.ts';

/** Text printed by `generate-ui --help`. */
const GENERATE_UI_HELP = `Generate tests for the page objects that your project exports.

Usage: pw-booty-strap generate-ui [options]

Options:
  --config <path>   Playwright config (default: playwright.config.*)
  --project <name>  Playwright project to open pages in (default: the first that runs @ui tests)
  --verbose         Print diagnostic detail to stderr (same as PW_BOOTY_STRAP_LOG=debug)
  -h, --help        Show this help

Opens each page a few times to see what is on it, so start your site first unless the config has a
\`webServer\`. Writes generated/ui/ in your testDir, and page-data.ts beside your page objects when
there is none.
`;

/** The flags of `generate-ui`. */
const OPTIONS = {
    config: { type: 'string' },
    project: { type: 'string' },
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/**
 * Generates the tests and says what was written and what is left to do.
 *
 * @param configFile - The config path, relative to `cwd` unless absolute.
 * @param cwd - The project root.
 * @param project - The Playwright project to open pages in.
 */
async function generate(
    configFile: string,
    cwd: string,
    project: string | undefined,
): Promise<void> {
    assertGenerationRuntime();
    const { warnings, additions, notes, pageData, ...changes } = await generateUi(
        configFile,
        cwd,
        project,
    );
    logWarnings(warnings);
    LOGGER.info(changesReport(changes));
    notes.forEach((note) => {
        LOGGER.info(`\n${note}`);
    });
    if (additions.length > 0) {
        LOGGER.info(
            `\nIf this is right for your pages, add it to ${pageData}:\n${additions.map((line) => `    ${line}`).join('\n')}`,
        );
    }
}

/**
 * Runs `generate-ui`.
 *
 * @param argv - The arguments after the subcommand name.
 * @param cwd - The project root. Defaults to the current directory.
 * @returns The process exit code: `0` on success, `1` when generation fails, and `2` for usage
 * errors.
 *
 * @internal
 */
export async function runGenerateUi(
    argv: readonly string[],
    cwd: string = process.cwd(),
): Promise<number> {
    return runCommand(argv, {
        options: OPTIONS,
        help: GENERATE_UI_HELP,
        run: async ({ config, project }) => {
            await generate(config ?? findConfigFile(cwd), cwd, project);
            return 0;
        },
    });
}
