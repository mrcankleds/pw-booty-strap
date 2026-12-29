// The `draft` command: parses its flags, writes a first page object and says what to do with it.

import type { ParseArgsOptionsConfig } from 'node:util';
import { assertGenerationRuntime, findConfigFile } from '../../generate/index.ts';
import { fileList, runCommand } from '../../lib/process/index.ts';
import type { TLeftOutReason } from '../../lib/page-draft.ts';
import { LOGGER } from '../../log/index.ts';
import { draftPage, type IDraft } from './draft-page.ts';
import { classNameOf, isClassName } from './naming.ts';

/** Text printed by `draft --help`. */
const DRAFT_HELP = `Write a first page object from a running page, for you to edit.

Usage: pw-booty-strap draft <address> [options]

Arguments:
  address            The page: a path below your baseURL, such as /login, or a whole address

Options:
  --name <name>      Name of the page object, such as LoginPage (default: from the address)
  --identity <name>  Who opens the page, one of your identities (default: that of your tests)
  --config <path>    Playwright config (default: playwright.config.*)
  --project <name>   Playwright project to open the page in (default: the first that runs @ui tests)
  --verbose          Print diagnostic detail to stderr (same as PW_BOOTY_STRAP_LOG=debug)
  -h, --help         Show this help

Opens the page with your Playwright config, so start your site first unless the config has a
\`webServer\`. It only looks, and never clicks or types. Writes one new file beside your page objects.
Existing files are never overwritten.
`;

/** The flags of `draft`. */
const OPTIONS = {
    name: { type: 'string' },
    identity: { type: 'string' },
    config: { type: 'string' },
    project: { type: 'string' },
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/** How the report puts each reason for leaving something out. */
const REASONS = {
    repeated: 'inside lists and tables',
    changing: 'with a name that looks personal or may change',
    unnamed: 'without an accessible name',
    ambiguous: 'with the same name as something else',
    tooMany: 'in an area that has many already',
} as const satisfies Record<TLeftOutReason, string>;

/**
 * Finds what is wrong with an address.
 *
 * @param address - The address as typed.
 * @returns The problem, or `undefined` when there is none.
 */
function addressProblem(address: string): string | undefined {
    if (/^[a-z]:[\\/]/iu.test(address)) {
        return 'That is a folder. Git Bash turns an address that starts with / into one, so leave out the first /, as in: draft login';
    }
    if (!URL.canParse(address, 'http://localhost')) {
        return 'That is not an address. Give a path, such as /login, or a whole address.';
    }
    const { protocol, username, password } = new URL(address, 'http://localhost');
    if (!/^https?:$/u.test(protocol)) {
        return 'The address must start with http:// or https://, or be a path such as /login.';
    }
    return username === '' && password === ''
        ? undefined
        : 'Leave the user name and password out of the address, because it is saved in the page object. Playwright has a setting for them, httpCredentials, which can read environment variables.';
}

/**
 * Says what was left out of a draft.
 *
 * @param leftOut - How many things, by reason.
 * @returns The lines, or none when nothing was.
 */
function leftOutReport(leftOut: IDraft['leftOut']): readonly string[] {
    const reasons = Object.entries(REASONS).flatMap(([reason, text]) => {
        const count = leftOut[reason as TLeftOutReason] ?? 0;
        return count === 0 ? [] : [`  ${String(count)} ${text}`];
    });
    return reasons.length === 0 ? [] : ['', 'Left out:', ...reasons];
}

/**
 * Says what was written and what is left to do.
 *
 * @param draft - The draft.
 * @returns The text.
 */
function report(draft: IDraft): string {
    const { file, pages, hasPages, exportLine, leftOut } = draft;
    return [
        fileList('Wrote', [file]),
        ...leftOutReport(leftOut),
        '',
        'Next steps:',
        `  1. ${hasPages ? `Add this line to ${pages}` : `Create ${pages} with this line`}:`,
        `       ${exportLine}`,
        `  2. Edit ${file}: rename parts, delete what no test needs, and check that nothing in it is private.`,
        '  3. Add what appears later, such as dialogs and messages. A draft cannot see them.',
    ].join('\n');
}

/**
 * Runs `draft`.
 *
 * @param argv - The arguments after the subcommand name.
 * @param cwd - The project root. Defaults to the current directory.
 * @returns The process exit code: `0` on success, `1` when the page cannot be drafted, and `2` for
 * usage errors.
 *
 * @internal
 */
export async function runDraft(
    argv: readonly string[],
    cwd: string = process.cwd(),
): Promise<number> {
    return runCommand(argv, {
        options: OPTIONS,
        help: DRAFT_HELP,
        allowPositionals: true,
        run: async ({ config, name, project, identity }, positionals) => {
            const [address, ...others] = positionals;
            if (address === undefined || others.length > 0) {
                LOGGER.error('Give one address, such as: draft /login\nRun with --help for usage.');
                return 2;
            }
            const problem = addressProblem(address);
            if (problem !== undefined) {
                LOGGER.error(problem);
                return 2;
            }
            const className = name ?? classNameOf(address);
            if (className === undefined || !isClassName(className)) {
                LOGGER.error(
                    'Name the page object with --name. The name starts with a capital letter and has only letters and digits, such as LoginPage.',
                );
                return 2;
            }
            assertGenerationRuntime();
            const configFile = config ?? findConfigFile(cwd);
            LOGGER.info(
                report(await draftPage({ cwd, configFile, address, className, project, identity })),
            );
            return 0;
        },
    });
}
