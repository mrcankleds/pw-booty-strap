// The `draft` command: parses its flags, writes a first page object and says what to do with it.

import { dirname, join, resolve } from 'node:path';
import type { ParseArgsOptionsConfig } from 'node:util';
import {
    assertGenerationRuntime,
    FileWriter,
    findConfigFile,
    loadUiSettings,
    quote,
} from '../../generate/index.ts';
import { COMMON_OPTIONS, fileList, runCommand, shellQuote } from '../../lib/process/index.ts';
import type { TLeftOutReason } from '../../lib/page-draft.ts';
import { DEFAULT_API_OUTPUT } from '../../lib/settings/index.ts';
import { listOf } from '../../lib/values/index.ts';
import { LOGGER } from '../../log/index.ts';
import { writePageIndex } from '../page-index.ts';
import { findUiFiles, type IUiProject } from '../project-files.ts';
import { choosePages, pagesToOffer } from './choose-pages.ts';
import {
    DRAFT_LANGUAGES,
    draftPages,
    findPlaces,
    type IDraft,
    type IDraftResult,
    type IPageToDraft,
    type TDraftLanguage,
} from './draft-page.ts';
import {
    findSite,
    linksOf,
    withSiteConfig,
    type ILookOptions,
    type ISiteFlags,
} from './look/index.ts';
import { planTests } from './emit/index.ts';
import { generateCommand } from './generate-command.ts';
import { classNameOf, isClassName } from './naming.ts';

/** Text printed by `draft --help`. */
const DRAFT_HELP = `Write first page objects from running pages, for you to edit.

Usage: pw-booty-strap draft <address...> [options]

Arguments:
  address            One or more pages: paths below your baseURL, such as /login, or whole addresses

Options:
  --links            List the pages that the address links to, and draft those that you pick
  --name <name>      Name of the page object, such as LoginPage (default: from the address)
  --language <name>  typescript or python (default: typescript). Python gets a plain Playwright class
  --folder <path>    Folder for page objects in Python (default: beside yours, or tests/pages)
  --tests            Write first tests for pytest too, beside that folder. For Python only
  --identity <name>  Who opens the pages, one of your identities (default: that of your tests)
  --config <path>    Playwright config (default: playwright.config.*)
  --project <name>   Playwright project to open the pages in (default: the first that runs @ui tests)
  --base-url <url>   Where your site is, to open it without a Playwright config. For Python only, as are:
  --browser <name>   chromium, firefox, webkit, chrome or msedge (default: chromium)
  --storage-state <path>  A login that Playwright saved, for pages behind a sign-in
  --verbose          Print diagnostic detail to stderr (same as PW_BOOTY_STRAP_LOG=debug)
  -h, --help         Show this help

Opens the pages with your Playwright config, so start your site first unless the config has a
\`webServer\`. It only looks, and never clicks or types. Writes a new file for each page, beside your page objects,
and never overwrites one of yours. With a pattern in \`ui.pages\`, it updates the generated index too.
`;

/** The flags of `draft`. */
const OPTIONS = {
    links: { type: 'boolean' },
    name: { type: 'string' },
    language: { type: 'string' },
    folder: { type: 'string' },
    tests: { type: 'boolean' },
    'base-url': { type: 'string' },
    browser: { type: 'string' },
    'storage-state': { type: 'string' },
    identity: { type: 'string' },
    config: { type: 'string' },
    project: { type: 'string' },
    ...COMMON_OPTIONS,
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
 * Whether a draft can be in a language.
 *
 * @param name - The language as typed.
 * @returns `true` for one of {@link DRAFT_LANGUAGES}.
 */
function isLanguage(name: string): name is TDraftLanguage {
    return Object.hasOwn(DRAFT_LANGUAGES, name);
}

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
 * @param draft - The draft.
 * @returns The lines, or none when nothing was.
 */
function leftOutReport(draft: IDraft): readonly string[] {
    const reasons = Object.entries(REASONS).flatMap(([reason, text]) => {
        const count = draft.leftOut[reason as TLeftOutReason] ?? 0;
        return count === 0 ? [] : [`  ${String(count)} ${text}`];
    });
    return reasons.length === 0 ? [] : ['', `Left out of ${draft.file}:`, ...reasons];
}

/**
 * Says what was written and what is left to do.
 *
 * @param result - What was done.
 * @param testSteps - How to go on to the tests.
 * @returns The text.
 */
function report(result: IDraftResult, testSteps: readonly string[]): string {
    const { written, drafts, pages, hasPages } = result;
    const lines = drafts.flatMap(({ exportLine }) => exportLine ?? []);
    const these = lines.length === 1 ? 'this line' : 'these lines';
    const edited = drafts.length === 1 ? (drafts[0]?.file ?? '') : 'each draft';
    const steps = listOf(
        lines.length > 0 &&
            [
                hasPages ? `Add ${these} to ${pages}:` : `Create ${pages} with ${these}:`,
                ...lines.map((line) => `       ${line}`),
            ].join('\n'),
        `Edit ${edited}: rename parts, delete what no test needs, and check that nothing in it is private.`,
        'Add what appears later, such as dialogs and messages. A draft cannot see them.',
        testSteps,
    );
    return [
        fileList('Wrote', written),
        ...drafts.flatMap(leftOutReport),
        '',
        'Next steps:',
        ...steps.map((step, index) => `  ${String(index + 1)}. ${step}`),
    ].join('\n');
}

/**
 * Shows what was done, and why some pages have no draft.
 *
 * @param result - What was done.
 * @param testSteps - How to go on to the tests.
 * @returns The exit code: `1` when a page has no draft.
 */
function showResult(result: IDraftResult, testSteps: readonly string[]): number {
    if (result.drafts.length > 0) {
        LOGGER.info(report(result, testSteps));
    }
    for (const problem of result.problems) {
        LOGGER.error(problem);
    }
    return result.problems.length === 0 ? 0 : 1;
}

/** What the arguments ask for. */
interface IArguments {
    /** The addresses, as typed. */
    readonly addresses: readonly string[];
    /** The name of the page object. */
    readonly name: string | undefined;
    /** Whether to offer the pages that the address links to. */
    readonly links: boolean;
}

/**
 * Finds what is wrong with a combination of arguments.
 *
 * @param given - The arguments.
 * @returns The problem, or `undefined` when there is none.
 */
function usageProblem(given: IArguments): string | undefined {
    const { addresses, name, links } = given;
    if (addresses.length === 0) {
        return 'Give one or more addresses, such as: draft /login\nRun with --help for usage.';
    }
    if (links && (addresses.length > 1 || name !== undefined)) {
        return 'With --links, give one address and no --name, such as: draft --links /';
    }
    return addresses.length > 1 && name !== undefined
        ? 'Leave out --name, or give one address. Several pages are named after their addresses.'
        : undefined;
}

/**
 * Finds the pages that the arguments name.
 *
 * @param given - The arguments.
 * @returns The pages, or what is wrong with the arguments.
 */
function pagesOf(given: IArguments): readonly IPageToDraft[] | string {
    const { addresses, name, links } = given;
    // The message never holds the address before this, because it may have a password in it.
    const problem = usageProblem(given) ?? addresses.map(addressProblem).find(Boolean);
    if (problem !== undefined) {
        return problem;
    }
    const pages = addresses.map((address) => ({
        address,
        className: name ?? classNameOf(address) ?? '',
    }));
    // With --links, the address is only where the search starts.
    const unnamed = links ? undefined : pages.find(({ className }) => !isClassName(className));
    return unnamed === undefined
        ? pages
        : `${name === undefined ? `${unnamed.address} gives no name for its page object. ` : ''}Name the page object with --name. The name starts with a capital letter and has only letters and digits, such as LoginPage.`;
}

/**
 * Finds the files of the project, and brings the generated file with the exports up to date. That comes
 * before Playwright runs, because the project's own fixtures may import it.
 *
 * @param configFile - The Playwright config.
 * @param cwd - The project root.
 * @returns The files.
 */
async function prepareFiles(configFile: string, cwd: string): Promise<IUiProject> {
    const files = findUiFiles(await loadUiSettings(configFile, cwd), configFile, cwd);
    const { pattern } = files;
    if (pattern !== undefined) {
        await writePageIndex({ ...files, pattern }, new FileWriter(cwd));
    }
    return files;
}

/** What to draft, and in what. */
interface IDraftRequest {
    /** The pages that the arguments name. */
    readonly given: readonly IPageToDraft[];
    /** Whether to offer the pages that the first one links to. */
    readonly links: boolean;
    /** The language of the drafts. */
    readonly language: TDraftLanguage;
    /** Whether to write tests too. */
    readonly tests: boolean;
    /** Where the site is, when it is opened without a config. */
    readonly baseURL: string | undefined;
    /** The login to open the pages with, without a config. */
    readonly storageState: string | undefined;
    /** The flags to repeat in a command for the user, each after a space. */
    readonly flags: string;
    /** The same flags, as given. */
    readonly values: TFlagValues;
}

/** The flags that decide where a draft goes and how its page is opened, so another command needs them too. */
const REPEATED = [
    'language',
    'folder',
    'base-url',
    'browser',
    'storage-state',
    'identity',
    'config',
    'project',
] as const satisfies readonly (keyof typeof OPTIONS)[];

/** The flags that only drafts in Python have. */
const PYTHON_ONLY = ['folder', 'base-url', 'browser', 'storage-state'] as const;

/** The values of the flags that take one. */
type TFlagValues = ISiteFlags &
    Readonly<Partial<Record<(typeof REPEATED)[number], string | undefined>>> & {
        /** Whether to write tests too. */
        readonly tests?: boolean | undefined;
    };

/**
 * Lets the user choose among a page and those that it links to.
 *
 * @param files - The project's files.
 * @param options - How to open the page.
 * @param request - What to draft.
 * @returns The chosen pages.
 */
async function chooseLinked(
    files: IUiProject,
    options: ILookOptions,
    request: IDraftRequest,
): Promise<readonly IPageToDraft[]> {
    const { given, language, flags } = request;
    const start = given[0]?.address ?? '/';
    const placeOf = await findPlaces(files, language);
    LOGGER.info(`Opening ${start} to see where its links go…`);
    const links = [{ address: start, label: '' }, ...(await linksOf(files, options, start))];
    const offered = pagesToOffer(links, (className) => 'file' in placeOf(className));
    if (offered.length === 0) {
        LOGGER.info(`Every page that ${start} links to has a page object already.`);
        return [];
    }
    return choosePages(offered, flags);
}

/**
 * Says how to run the new tests in Python.
 *
 * @param result - What was done.
 * @param request - What was drafted.
 * @returns The step, or none when there are no tests.
 */
function pythonSteps(result: IDraftResult, request: IDraftRequest): readonly string[] {
    const testFiles = result.drafts.flatMap(({ testFile }) => testFile ?? []);
    if (testFiles.length === 0) {
        return [];
    }
    const { given, baseURL } = request;
    const site = baseURL === undefined ? '<address of your site>' : shellQuote(baseURL);
    const isWhole = baseURL === undefined && given.every(({ address }) => URL.canParse(address));
    const options = isWhole ? [] : ['--base-url', site];
    const command = ['pytest', ...testFiles.map((file) => shellQuote(file)), ...options].join(' ');
    return [`Install pytest-playwright, and run the tests:\n       ${command}`];
}

/**
 * Says how to have the tests written in TypeScript or JavaScript.
 *
 * @param cwd - The project root.
 * @param values - The flags.
 * @returns The steps.
 */
function generateSteps(cwd: string, values: TFlagValues): readonly string[] {
    const { identity } = values;
    return listOf(
        // `--identity` counts for the draft only.
        identity !== undefined &&
            `Say in page-data.ts, for each new page, who opens it in the tests: identity: { ui: ${quote(identity)} }`,
        `Have the tests written:\n       ${generateCommand(cwd, values)}`,
    );
}

/**
 * Drafts the pages, and shows what was done.
 *
 * @param files - The project's files.
 * @param options - How to open the pages.
 * @param request - What to draft.
 * @returns The exit code.
 */
async function draftRequested(
    files: IUiProject,
    options: ILookOptions,
    request: IDraftRequest,
): Promise<number> {
    const { given, links, language, storageState } = request;
    const tests = request.tests
        ? planTests(files.cwd, dirname(files.pages), storageState)
        : undefined;
    if (typeof tests === 'string') {
        LOGGER.error(tests);
        return 2;
    }
    const wanted = links ? await chooseLinked(files, options, request) : given;
    if (wanted.length === 0) {
        return 0;
    }
    const result = await draftPages(files, options, wanted, { language, tests });
    const testSteps =
        language === 'python'
            ? pythonSteps(result, request)
            : generateSteps(files.cwd, request.values);
    return showResult(result, testSteps);
}

/**
 * Has page objects go to a folder that the user names.
 *
 * @param files - The project's files.
 * @param folder - The folder, or `undefined` to leave it.
 * @returns The files.
 */
function inFolder(files: IUiProject, folder: string | undefined): IUiProject {
    return folder === undefined
        ? files
        : { ...files, pages: join(resolve(files.cwd, folder), 'index.ts'), pattern: undefined };
}

/**
 * Reads what to draft from the arguments.
 *
 * @param values - The flags.
 * @param given - The arguments that name the pages.
 * @returns What to draft, or what is wrong with the arguments.
 */
function requestOf(values: TFlagValues, given: IArguments): IDraftRequest | string {
    const { language = 'typescript' } = values;
    if (!isLanguage(language)) {
        return `--language is one of: ${Object.keys(DRAFT_LANGUAGES).join(', ')}.`;
    }
    const misplaced = PYTHON_ONLY.find((name) => values[name] !== undefined);
    if (language !== 'python' && misplaced !== undefined) {
        return `--${misplaced} is for page objects in Python, so add --language python.`;
    }
    if (language !== 'python' && values.tests === true) {
        return '--tests is for page objects in Python, so add --language python. For yours, `pw-booty-strap generate-ui` writes tests.';
    }
    const pages = pagesOf(given);
    const flags = REPEATED.flatMap((name) => {
        const value = values[name];
        return value === undefined ? [] : [` --${name} ${shellQuote(value)}`];
    });
    return typeof pages === 'string'
        ? pages
        : {
              given: pages,
              links: given.links,
              language,
              tests: values.tests === true,
              baseURL: values['base-url'],
              storageState: values['storage-state'],
              flags: `${flags.join('')}${values.tests === true ? ' --tests' : ''}`,
              values,
          };
}

/**
 * Runs `draft`.
 *
 * @param argv - The arguments after the subcommand name.
 * @param cwd - The project root. Defaults to the current directory.
 * @returns The process exit code: `0` on success, `1` when a page cannot be drafted, and `2` for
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
        run: async (values, addresses) => {
            const { config, name, project, identity, folder, links = false } = values;
            const request = requestOf(values, { addresses, name, links });
            if (typeof request === 'string') {
                LOGGER.error(request);
                return 2;
            }
            const site =
                request.language === 'python' ? findSite(values, addresses, cwd) : undefined;
            if (typeof site === 'string') {
                LOGGER.error(site);
                return 2;
            }
            assertGenerationRuntime();
            if (site !== undefined) {
                return withSiteConfig(site, async (testDir, configFile) => {
                    const settings = { ui: {}, apis: [], apiOutput: DEFAULT_API_OUTPUT, testDir };
                    const files = inFolder(findUiFiles(settings, configFile, cwd), folder);
                    const place = { cwd: testDir, configFile, isTemporary: true };
                    const options = { ...place, project: undefined, identity: undefined };
                    return draftRequested(files, options, request);
                });
            }
            const configFile = config ?? findConfigFile(cwd);
            const files = inFolder(await prepareFiles(configFile, cwd), folder);
            const options = { cwd, configFile, project, identity, isTemporary: false };
            return draftRequested(files, options, request);
        },
    });
}
