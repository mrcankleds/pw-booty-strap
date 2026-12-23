// Writes the generated UI tests of a project.

import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { FileWriter, loadUiSettings } from '../generate/index.ts';
import { assertWritablePath } from '../lib/write-path.ts';
import { LOGGER } from '../log/index.ts';
import { renderPageData } from './emit-page-data.ts';
import { pageSettings, renderPageTests } from './emit-page-tests.ts';
import { findUiProject, shownPath, type IUiProject } from './project-files.ts';
import { readPages, type IReadPage } from './read-pages.ts';

/** What `generate-ui` did. */
export interface IGenerateUiResult {
    /** The files created or changed, relative to the project root. */
    readonly written: readonly string[];
    /** The files deleted because their page object is gone, relative to the project root. */
    readonly deleted: readonly string[];
    /** What the user should know, such as a page that could not be opened. */
    readonly warnings: readonly string[];
    /** Lines to add to the `page-data.ts` that is there already. */
    readonly additions: readonly string[];
    /** Where that file is, relative to the project root. */
    readonly pageData: string;
}

/**
 * Takes the first line of an error message, without the colours of a terminal.
 *
 * @param message - The message.
 * @returns The line.
 */
function firstLine(message: string): string {
    const plain = stripVTControlCharacters(message);
    return plain.split('\n').find((line) => line.trim() !== '') ?? plain;
}

/**
 * Says what the user should know about a page object.
 *
 * @param page - The page object.
 * @returns The messages.
 */
function warningsOf(page: IReadPage): readonly string[] {
    const { name, description, visit } = page;
    const problem = visit.problem === undefined ? undefined : firstLine(visit.problem);
    if (visit.parts === undefined && description?.problem !== undefined) {
        return [
            `${name} has no tests, because it could not be created: ${firstLine(description.problem)} If it needs options, set \`open\` for it in page-data.ts.`,
        ];
    }
    if (problem === undefined) {
        return visit.hadNothing === true
            ? [
                  `${name} had nothing to show, so it is not known which part says so. Set \`whenEmpty\` for it in page-data.ts, or run this again when there is something.`,
              ]
            : [];
    }
    return visit.sentTo === undefined
        ? [`${name} could not be opened, so its tests may need settings: ${problem}`]
        : [problem];
}

/**
 * Writes the tests of one page object.
 *
 * @param project - The project's files.
 * @param writer - Writes the files.
 * @param page - The page object.
 */
async function writeTests(project: IUiProject, writer: FileWriter, page: IReadPage): Promise<void> {
    const { name, description, visit } = page;
    // A page object that only its own `open` can create is known from the visit.
    const found = visit.parts === undefined ? description : { ...visit, parts: visit.parts };
    if (found === undefined || ('problem' in found && found === description)) {
        return;
    }
    const values =
        found.api === undefined ? undefined : join(project.apiTests, found.api.slug, 'index.ts');
    const file = join(project.output, `${name}.spec.ts`);
    await assertWritablePath(project.cwd, file);
    await writer.writeGenerated(
        file,
        renderPageTests(project, {
            name,
            parts: found.parts,
            api: found.api,
            apiValues: values !== undefined && existsSync(values) ? values : undefined,
        }),
    );
}

/**
 * Generates tests for the page objects of a project.
 *
 * @param configFile - The Playwright config, relative to `cwd` unless absolute.
 * @param cwd - The project root.
 * @param playwrightProject - The Playwright project to open pages in.
 * @returns What was done.
 * @throws An `Error` when the settings are wrong, the page objects cannot be read, or a path to be
 *   written is outside the project or reached through a symbolic link.
 *
 * @internal
 */
export async function generateUi(
    configFile: string,
    cwd: string,
    playwrightProject?: string,
): Promise<IGenerateUiResult> {
    const project = findUiProject(await loadUiSettings(configFile, cwd), configFile, cwd);
    LOGGER.info('Opening your pages to see what is on them…');
    const pages = await readPages(project, configFile, playwrightProject);
    if (pages.length === 0) {
        throw new Error(
            `${shownPath(cwd, project.pages)} exports no page objects. Export each class that \`definePage\` made by its name.`,
        );
    }
    const writer = new FileWriter(cwd);
    const hadPageData = existsSync(project.pageData);
    // A file that is there is the user's and is never written, so it may be a link.
    if (!hadPageData) {
        await assertWritablePath(cwd, project.pageData);
    }
    await writer.writeOnce(project.pageData, renderPageData(project, pages));
    for (const page of pages) {
        await writeTests(project, writer, page);
    }
    const files = new Set(pages.map(({ name }) => `${name}.spec.ts`));
    await assertWritablePath(cwd, project.output);
    await writer.removeStale(project.output, (path) => files.has(basename(path)));
    return {
        written: writer.written,
        deleted: writer.deleted,
        warnings: [...writer.warnings, ...pages.flatMap(warningsOf)],
        additions: hadPageData ? pages.flatMap(({ name, visit }) => pageSettings(name, visit)) : [],
        pageData: shownPath(cwd, project.pageData),
    };
}
