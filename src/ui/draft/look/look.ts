// Has the project's own Playwright open pages, for `draft`.

import { join } from 'node:path';
import { importPath, quote } from '../../../generate/index.ts';
import { ownPlaywrightVersion } from '../../../lib/process/index.ts';
import {
    PAGE_LINKS_FILE,
    PAGE_LOOK_FILE,
    type ILinkedPage,
    type IPageLook,
    type IPageLookProblem,
} from '../../../lib/page-draft.ts';
import { PACKAGE_FIXTURES, type IUiProject } from '../../project-files.ts';
import { firstLine, readResult, runTemporaryTest } from '../../read/index.ts';

/**
 * How to open pages.
 *
 * @internal
 */
export interface ILookOptions {
    /** The project root. */
    readonly cwd: string;
    /** The Playwright config, relative to the root unless absolute. */
    readonly configFile: string;
    /** The Playwright project to open the pages in. */
    readonly project: string | undefined;
    /** Who opens the pages, when it is not the default. */
    readonly identity: string | undefined;
    /** Whether {@link cwd} is a temporary folder, with a config for a site and nothing installed. */
    readonly isTemporary: boolean;
}

/** What to do when a page needs a sign-in, or cannot be opened, with a config and without one. */
const ADVICE = {
    project: {
        signIn: 'name them with --identity',
        start: 'Start your site first, or give your config a `webServer`. A path such as /login also needs a `baseURL`.',
    },
    temporary: {
        signIn: 'give their login, which Playwright saved, with --storage-state',
        start: 'Start your site first, and check its address.',
    },
} as const;

/** What to do with each page: a method of `PageReader`, and the file that it writes. */
const ACTIONS = { look: PAGE_LOOK_FILE, links: PAGE_LINKS_FILE } as const;

/**
 * Renders the test file that opens the pages. Each has a test and a folder for its result.
 *
 * @param files - The project's files.
 * @param options - How to open the pages.
 * @param action - What to do with each.
 * @param pages - The address of each, with the folder for its result.
 * @returns The file content.
 */
function renderLook(
    files: Pick<IUiProject, 'fixtures' | 'testDir'>,
    options: ILookOptions,
    action: keyof typeof ACTIONS,
    pages: readonly (readonly [address: string, results: string])[],
): string {
    const { fixtures, testDir } = files;
    const { identity, isTemporary } = options;
    const own = isTemporary ? import.meta.resolve(PACKAGE_FIXTURES) : PACKAGE_FIXTURES;
    const test = fixtures === undefined ? own : importPath(testDir, fixtures);
    return [
        '// Exists only while `pw-booty-strap draft` runs. Delete it if that was stopped.',
        '',
        `import { PageReader } from ${quote(own)};`,
        `import { test } from ${quote(test)};`,
        '',
        ...(identity === undefined
            ? []
            : [`test.use({ identity: { ui: ${quote(identity)} } });`, '']),
        ...pages.flatMap(([address, results], index) => [
            `test('page ${String(index + 1)} is looked at', async ({ web, baseURL }) => {`,
            `    await PageReader.${action}({ web }, { address: ${quote(address)}, baseURL }, ${quote(results)});`,
            '});',
            '',
        ]),
    ].join('\n');
}

/**
 * Says why a page cannot be seen.
 *
 * @param address - Its address, as the user typed it.
 * @param found - What went wrong.
 * @param advice - What to do about it.
 * @returns The message.
 */
function problemMessage(
    address: string,
    found: IPageLookProblem,
    advice: (typeof ADVICE)[keyof typeof ADVICE],
): string {
    const { sentTo, status, problem = '' } = found;
    if (sentTo !== undefined) {
        return `${address} sent the visitor to ${sentTo}, so nothing was written. If the page is for somebody who is signed in, ${advice.signIn}. To draft the other page, give its address.`;
    }
    return status === undefined
        ? `${address} could not be opened: ${firstLine(problem)}\n${advice.start}`
        : `${address} answered ${String(status)}, so nothing was written. Check the address.`;
}

/**
 * Says why Playwright did not get as far as opening a page. The browser is often what is missing without
 * a config, because Playwright in another language has its own, of another version.
 *
 * @param address - The address of the page.
 * @param output - What Playwright printed.
 * @param isTemporary - Whether there is no config.
 * @returns The message.
 */
function notOpenedMessage(address: string, output: string, isTemporary: boolean): string {
    return isTemporary && /Executable doesn't exist|is not found at/u.test(output)
        ? `The browser to open ${address} with is not installed. The browsers of Playwright for Python are often of another version. Either use the Chrome or Edge of this computer, with --browser chrome or --browser msedge, or download one:\n  npx --package @playwright/test@${ownPlaywrightVersion()} playwright install chromium`
        : `Playwright could not open ${address}:\n\n${output.trim()}`;
}

/**
 * Opens pages, all in one run of Playwright.
 *
 * @typeParam TSeen - What is seen on each.
 * @param files - The project's files.
 * @param options - How to open them.
 * @param action - What to do with each.
 * @param addresses - Their addresses.
 * @returns What was seen on each or why it cannot be seen, in the same order.
 * @throws An `Error` when Playwright did not get as far as opening them.
 */
async function openAll<TSeen extends object>(
    files: IUiProject,
    options: ILookOptions,
    action: keyof typeof ACTIONS,
    addresses: readonly string[],
): Promise<readonly (TSeen | string)[]> {
    const { cwd, configFile, project, isTemporary } = options;
    const advice = ADVICE[isTemporary ? 'temporary' : 'project'];
    const render = (results: string): string =>
        renderLook(
            files,
            options,
            action,
            addresses.map((address, index) => [address, join(results, String(index))]),
        );
    return runTemporaryTest(
        { cwd, folder: files.testDir, configFile, project, render, usesOwnPlaywright: isTemporary },
        async (results, output) =>
            Promise.all(
                addresses.map(async (address, index) => {
                    const file = join(results, String(index), ACTIONS[action]);
                    const seen = await readResult<TSeen | IPageLookProblem>(file);
                    if (seen === undefined) {
                        throw new Error(notOpenedMessage(address, output, isTemporary));
                    }
                    const isProblem = 'problem' in seen || 'status' in seen || 'sentTo' in seen;
                    return isProblem ? problemMessage(address, seen, advice) : (seen as TSeen);
                }),
            ),
    );
}

/**
 * Opens pages and says what is on them.
 *
 * @param files - The project's files.
 * @param options - How to open them.
 * @param addresses - Their addresses.
 * @returns What is on each or why there is nothing to draft from, in the same order.
 * @throws An `Error` when Playwright did not get as far as opening them.
 *
 * @internal
 */
export async function lookAt(
    files: IUiProject,
    options: ILookOptions,
    addresses: readonly string[],
): Promise<readonly (IPageLook | string)[]> {
    const looks = await openAll<IPageLook>(files, options, 'look', addresses);
    return looks.map((look, index) =>
        typeof look === 'object' && look.areas.length === 0
            ? `${addresses[index] ?? ''} shows nothing that a draft can name, so nothing was written. Its buttons, links and fields may lack accessible names, or appear only later.`
            : look,
    );
}

/**
 * Finds the pages that a page links to.
 *
 * @param files - The project's files.
 * @param options - How to open it.
 * @param address - Its address.
 * @returns The pages, in the order of the links.
 * @throws An `Error` when the page cannot be seen.
 *
 * @internal
 */
export async function linksOf(
    files: IUiProject,
    options: ILookOptions,
    address: string,
): Promise<readonly ILinkedPage[]> {
    const [found = []] = await openAll<readonly ILinkedPage[]>(files, options, 'links', [address]);
    if (typeof found === 'string') {
        throw new Error(found);
    }
    return found;
}
