// The `generate-api` command: parses its flags, runs the generator and reports the result.

import type { ParseArgsOptionsConfig } from 'node:util';
import { logWarnings, runCommand } from '../../lib/command.ts';
import { MINIMUM_NODE_VERSION } from '../../lib/node-version.ts';
import { LOGGER } from '../../log/index.ts';
import {
    differentVersionsMessage,
    missingPackagesMessage,
    uninstalledGeneratorPackages,
} from './generator-packages.ts';
import { reportOf } from './report.ts';
import { assertGenerationRuntime, findConfigFile, loadApiSettings } from '../../generate/index.ts';

/**
 * The logger for this command.
 *
 * @internal
 */
const LOG = LOGGER.child('generate-api');

/**
 * Text printed by `generate-api --help`.
 *
 * @internal
 */
const GENERATE_API_HELP = `Generate typed API wrappers from OpenAPI or Swagger schemas.

Usage: pw-booty-strap generate-api [options]

Options:
  --offline         Use the saved schema snapshots instead of downloading
  --config <path>   Playwright config with your APIs (default: playwright.config.ts)
  --verbose         Print diagnostic detail to stderr (same as PW_BOOTY_STRAP_LOG=debug)
  -h, --help        Show this help

Needs Node ${MINIMUM_NODE_VERSION} or newer. Only files below the configured output folder, the schema
snapshots in docs/api-schema/snapshots/ and, with \`generateTests\`, generated/api/ in your testDir are written.
`;

/**
 * The flags of `generate-api`.
 *
 * @internal
 */
const OPTIONS = {
    offline: { type: 'boolean' },
    config: { type: 'string' },
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/**
 * Generates every API in the config and lists what was written.
 *
 * @param configFile - The config path, relative to `cwd` unless absolute.
 * @param offline - Whether to use the saved schema snapshots instead of downloading.
 * @param cwd - The project root.
 * @returns The process exit code: `0` on success and `2` when the packages that generation needs are
 * not installed.
 * @throws An `Error` when the runtime or the config is unsuitable, or generation fails.
 */
async function generate(configFile: string, offline: boolean, cwd: string): Promise<number> {
    assertGenerationRuntime();
    const missing = uninstalledGeneratorPackages();
    if (missing.length > 0) {
        LOGGER.error(await missingPackagesMessage(missing, cwd));
        return 2;
    }
    const different = await differentVersionsMessage(cwd);
    if (different !== undefined) {
        LOGGER.warn(`warning: ${different}`);
    }
    // Imported here, not at the top: it loads those packages, which are optional peers.
    const { generateApis } = await import('./generate.ts');
    const { settings, testDir } = await loadApiSettings(configFile, cwd);
    LOG.debug(`API settings loaded from ${configFile}`);
    const result = await generateApis(settings, { cwd, offline, configFile, testDir });
    logWarnings(result.warnings);
    LOGGER.info(`${reportOf(result)}\n`);
    return 0;
}

/**
 * Runs `generate-api`.
 *
 * @param argv - The arguments after the subcommand name.
 * @param cwd - The project root. Defaults to the current directory.
 * @returns The process exit code: `0` on success, `1` when generation fails, and `2` for usage
 * errors or when the packages that generation needs are not installed.
 *
 * @public
 */
export async function runGenerateApi(
    argv: readonly string[],
    cwd: string = process.cwd(),
): Promise<number> {
    return runCommand(argv, {
        options: OPTIONS,
        help: GENERATE_API_HELP,
        run: async ({ config, offline = false }) =>
            generate(config ?? findConfigFile(cwd), offline, cwd),
    });
}
