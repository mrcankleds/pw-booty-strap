// Writes the generated UI tests of a project.

import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { FileWriter, loadUiSettings } from '../generate/index.ts';
import { assertWritablePath } from '../lib/write-path.ts';
import { LOGGER } from '../log/index.ts';
import { LINK_TESTS_FILE, renderLinkTests } from './emit-link-tests.ts';
import { renderPageData } from './emit-page-data.ts';
import { pageSettings, renderPageTests } from './emit-page-tests.ts';
import { findUiProject, shownPath, type IUiProject } from './project-files.ts';
import { readPages, type IReadPage } from './read-pages.ts';
import { firstLine } from './temporary-test.ts';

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
 * Says what the user should know about a page object.
 *
 * @param page - The page object.
 * @returns The messages.
 */
function warningsOf(page: IReadPage): readonly string[] {
    const { name, description, visit } = page;
    const problem = visit.problem === undefined ? undefined : firstLine(visit.problem);
    if (visit.parts === undefined && description?.problem !== undefined) {
        const reason = firstLine(description.problem).replace(/[^.!?]$/u, '$&.');
        return [
            `${name} has no tests, because it could not be created: ${reason} If it needs options, set \`open\` for it in page-data.ts.`,
        ];
    }
    if (problem === undefined) {
        return [];
    }
    return visit.sentTo === undefined
        ? [`${name} could not be opened, so its tests may need settings: ${problem}`]
        : [problem];
}

/**
 * Says what the user should know about the data that a page shows.
 *
 * @param page - The page object.
 * @returns The messages.
 */
function dataWarningsOf(page: IReadPage): readonly string[] {
    const { name, visit } = page;
    const { dataFrom, hadNoList, hadNothing, wasNotAsked } = visit;
    if (hadNothing === true) {
        return [
            `${name} had nothing to show, so it is not known which part says so. Set \`whenEmpty\` for it in page-data.ts, or run this again when there is something.`,
        ];
    }
    if (dataFrom === undefined) {
        return [];
    }
    if (wasNotAsked === true) {
        return [
            `${name} never asked for ${dataFrom} while it opened, so its data tests will be skipped. Check \`dataFrom\` in page-data.ts. Only a \`GET\` that the browser sends counts.`,
        ];
    }
    return hadNoList === true
        ? [
              `${name} has no test for when there is nothing to show, because the answer from ${dataFrom} does not hold exactly one list.`,
          ]
        : [];
}

/**
 * Says which classes have no tests because nothing says where they are.
 *
 * @param classes - The classes.
 * @returns The message, or none when there are no such classes.
 */
function noAddressWarning(classes: readonly IReadPage[]): readonly string[] {
    const names = classes.map(({ name }) => name).join(', ');
    return names === ''
        ? []
        : [
              `No tests for ${names}: nothing says where to find them. Give a page a \`path\` or a \`goto()\` without arguments, or set \`open\` for it in page-data.ts. Components and base classes need nothing.`,
          ];
}

/**
 * Writes the tests of one page object.
 *
 * @param project - The project's files.
 * @param writer - Writes the files.
 * @param page - The page object.
 * @returns Whether it has tests: one that could not be created has none.
 */
async function writeTests(
    project: IUiProject,
    writer: FileWriter,
    page: IReadPage,
): Promise<boolean> {
    const { name, description, visit } = page;
    // A page object that only its own `open` can create is known from the visit.
    const found = visit.parts === undefined ? description : { ...visit, parts: visit.parts };
    if (found === undefined || ('problem' in found && found === description)) {
        return false;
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
            dataFrom: found.dataFrom,
            hadNoList: visit.hadNoList,
            apiValues: values !== undefined && existsSync(values) ? values : undefined,
        }),
    );
    return true;
}

/**
 * Writes the test of links and images, unless the settings leave it out.
 *
 * @param project - The project's files.
 * @param writer - Writes the file.
 * @param names - The names of the page objects that have tests.
 * @returns The name of the file, or none when there is nothing to test.
 */
async function writeLinkTests(
    project: IUiProject,
    writer: FileWriter,
    names: readonly string[],
): Promise<readonly string[]> {
    const { cwd, ignoredLinks, output } = project;
    if (ignoredLinks === undefined || names.length === 0) {
        return [];
    }
    const file = join(output, LINK_TESTS_FILE);
    await assertWritablePath(cwd, file);
    await writer.writeGenerated(file, renderLinkTests(project, ignoredLinks, names));
    return [LINK_TESTS_FILE];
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
    const found = await readPages(project, configFile, playwrightProject);
    if (found.length === 0) {
        throw new Error(
            `${shownPath(cwd, project.pages)} exports no page objects. Export each class by its name.`,
        );
    }
    const pages = found.filter(({ description }) => description?.hasNoAddress !== true);
    const others = found.filter((page) => !pages.includes(page));
    const writer = new FileWriter(cwd);
    const hadPageData = existsSync(project.pageData);
    // A file that is there is the user's and is never written, so it may be a link.
    if (!hadPageData) {
        await assertWritablePath(cwd, project.pageData);
    }
    await writer.writeOnce(project.pageData, renderPageData(project, pages));
    const tested: string[] = [];
    for (const page of pages) {
        if (await writeTests(project, writer, page)) {
            tested.push(page.name);
        }
    }
    const files = new Set([
        ...pages.map(({ name }) => `${name}.spec.ts`),
        ...(await writeLinkTests(project, writer, tested)),
    ]);
    await assertWritablePath(cwd, project.output);
    await writer.removeStale(project.output, (path) => files.has(basename(path)));
    return {
        written: writer.written,
        deleted: writer.deleted,
        warnings: [
            ...writer.warnings,
            ...pages.flatMap(warningsOf),
            ...(project.apiData ? pages.flatMap(dataWarningsOf) : []),
            ...noAddressWarning(others),
        ],
        additions: hadPageData ? pages.flatMap(({ name, visit }) => pageSettings(name, visit)) : [],
        pageData: shownPath(cwd, project.pageData),
    };
}
