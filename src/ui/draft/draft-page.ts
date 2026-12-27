// Writes the first draft of a page object, from what the running page shows.

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { FileWriter, importPath, loadUiSettings, quote } from '../../generate/index.ts';
import { PAGE_LOOK_FILE, type IPageLook, type IPageLookProblem } from '../../lib/page-draft.ts';
import { assertWritablePath } from '../../lib/write-path.ts';
import { LOGGER } from '../../log/index.ts';
import { findUiFiles, PACKAGE_FIXTURES, shownPath, type IUiProject } from '../project-files.ts';
import { firstLine, readResult, runTemporaryTest } from '../temporary-test.ts';
import { renderDraft } from './emit-draft.ts';
import { fileNameOf } from './naming.ts';

/**
 * What to draft.
 *
 * @internal
 */
export interface IDraftRequest {
    /** The project root. */
    readonly cwd: string;
    /** The Playwright config, relative to the root unless absolute. */
    readonly configFile: string;
    /** The address of the page, as the user typed it. */
    readonly address: string;
    /** The name of the page object. */
    readonly className: string;
    /** The Playwright project to open the page in. */
    readonly project: string | undefined;
    /** Who opens the page, when it is not the default. */
    readonly identity: string | undefined;
}

/**
 * What `draft` did.
 *
 * @internal
 */
export interface IDraft {
    /** The file, relative to the project root. */
    readonly file: string;
    /** The file that exports the page objects, relative to the project root. */
    readonly pages: string;
    /** Whether that file is there. */
    readonly hasPages: boolean;
    /** The line to add to it. */
    readonly exportLine: string;
    /** How many things were left out, by reason. */
    readonly leftOut: IPageLook['leftOut'];
}

/**
 * Renders the test file that looks at the page.
 *
 * @param files - The project's files.
 * @param request - What to draft.
 * @param results - The folder for the result.
 * @returns The file content.
 */
function renderLook(
    files: Pick<IUiProject, 'fixtures' | 'testDir'>,
    request: Pick<IDraftRequest, 'address' | 'identity'>,
    results: string,
): string {
    const { address, identity } = request;
    const { fixtures, testDir } = files;
    const test = fixtures === undefined ? PACKAGE_FIXTURES : importPath(testDir, fixtures);
    return [
        '// Exists only while `pw-booty-strap draft` runs. Delete it if that was stopped.',
        '',
        `import { PageReader } from ${quote(PACKAGE_FIXTURES)};`,
        `import { test } from ${quote(test)};`,
        '',
        ...(identity === undefined
            ? []
            : [`test.use({ identity: { ui: ${quote(identity)} } });`, '']),
        "test('the page is looked at', async ({ web, baseURL }) => {",
        `    await PageReader.look({ web }, { address: ${quote(address)}, baseURL }, ${quote(results)});`,
        '});',
        '',
    ].join('\n');
}

/**
 * Checks that nothing is in the way of the new page object, before the page is opened.
 *
 * @param files - The project's files.
 * @param className - The page object.
 * @returns The absolute path of its file.
 * @throws An `Error` when the file or the name is used.
 */
async function freeFile(files: IUiProject, className: string): Promise<string> {
    const { cwd, pages } = files;
    const folder = dirname(pages);
    const others = existsSync(folder) ? await readdir(folder) : [];
    const file = join(folder, fileNameOf(className, others, extname(pages)));
    await assertWritablePath(cwd, file);
    const other = `Choose another name, such as --name New${className}.`;
    if (existsSync(file)) {
        throw new Error(`${shownPath(cwd, file)} exists already, so nothing was written. ${other}`);
    }
    const exported = existsSync(pages) ? await readFile(pages, 'utf8') : '';
    if (new RegExp(`\\b${className}\\b`, 'u').test(exported)) {
        throw new Error(
            `${shownPath(cwd, pages)} has a ${className} already, so nothing was written. ${other}`,
        );
    }
    return file;
}

/**
 * Says why there is nothing to draft from.
 *
 * @param request - What to draft.
 * @param found - What went wrong.
 * @returns The message.
 */
function problemMessage(request: IDraftRequest, found: IPageLookProblem): string {
    const { address } = request;
    const { sentTo, status, problem = '' } = found;
    if (sentTo !== undefined) {
        return `${address} sent the visitor to ${sentTo}, so nothing was written. If the page is for somebody who is signed in, name them with --identity. To draft the other page, give its address.`;
    }
    return status === undefined
        ? `${address} could not be opened: ${firstLine(problem)}\nStart your site first, or give your config a \`webServer\`. A path such as /login also needs a \`baseURL\`.`
        : `${address} answered ${String(status)}, so nothing was written. Check the address.`;
}

/**
 * Opens the page and says what is on it.
 *
 * @param files - The project's files.
 * @param request - What to draft.
 * @returns What is on it.
 * @throws An `Error` when the page cannot be seen, or has nothing to name.
 */
async function look(files: IUiProject, request: IDraftRequest): Promise<IPageLook> {
    const { cwd, configFile, project } = request;
    const render = (results: string): string => renderLook(files, request, results);
    const found = await runTemporaryTest(
        { cwd, folder: files.testDir, configFile, project, render },
        async (results, output) => {
            const result = await readResult<IPageLook | IPageLookProblem>(
                join(results, PAGE_LOOK_FILE),
            );
            if (result === undefined) {
                throw new Error(`Playwright could not open the page:\n\n${output.trim()}`);
            }
            return result;
        },
    );
    if (!('areas' in found)) {
        throw new Error(problemMessage(request, found));
    }
    if (found.areas.length === 0) {
        throw new Error(
            `${request.address} shows nothing that a draft can name, so nothing was written. Its buttons, links and fields may lack accessible names, or appear only later.`,
        );
    }
    return found;
}

/**
 * Writes the line that exports a new page object, in the way that the project's other ones are.
 *
 * @param className - The page object.
 * @param path - The import path of its file.
 * @param pages - What the file with the exports has so far.
 * @returns The line.
 */
function exportLineOf(className: string, path: string, pages: string): string {
    return /\bmodule\.exports\b/u.test(pages)
        ? `module.exports.${className} = require(${quote(path)}).${className};`
        : `export { ${className} } from ${quote(path)};`;
}

/**
 * Writes the first draft of a page object.
 *
 * @param request - What to draft.
 * @returns What was written, and what is left to do.
 * @throws An `Error` when the settings are wrong, something is in the way, or the page cannot be seen.
 *
 * @internal
 */
export async function draftPage(request: IDraftRequest): Promise<IDraft> {
    const { cwd, configFile, address, className } = request;
    const files = findUiFiles(await loadUiSettings(configFile, cwd), configFile, cwd);
    const file = await freeFile(files, className);
    LOGGER.info(`Opening ${address} to see what is on it…`);
    const found = await look(files, request);
    const writer = new FileWriter(cwd);
    await writer.writeOnce(file, renderDraft(className, found));
    const hasPages = existsSync(files.pages);
    const exported = hasPages ? await readFile(files.pages, 'utf8') : '';
    return {
        file: shownPath(cwd, file),
        pages: shownPath(cwd, files.pages),
        hasPages,
        exportLine: exportLineOf(className, importPath(dirname(files.pages), file), exported),
        leftOut: found.leftOut,
    };
}
