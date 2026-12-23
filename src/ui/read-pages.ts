// Has Playwright read the page objects, in a temporary test file.

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { GENERATED_MARKER, importPath, quote } from '../generate/index.ts';
import { runPlaywright } from '../lib/run-playwright.ts';
import {
    PAGE_NAMES_FILE,
    PAGE_READER_FILE,
    PAGE_READING_ENV,
    type IPageDescription,
    type IPageReading,
    type IPageVisit,
} from '../lib/ui-files.ts';
import { assertWritablePath } from '../lib/write-path.ts';
import { LOGGER } from '../log/index.ts';
import { PACKAGE_FIXTURES, type IUiProject } from './project-files.ts';

/** The logger for reading page objects. */
const LOG = LOGGER.child('generate-ui');

/** A page object, and what a visitor saw when it was opened. */
export interface IReadPage {
    /** The name that it is exported with. */
    readonly name: string;
    /** What the class says, or `undefined` when it could not be read. */
    readonly description: IPageDescription | undefined;
    /** What a visitor saw. */
    readonly visit: IPageVisit;
}

/**
 * Renders the file that reads the page objects.
 *
 * @param project - The project's files.
 * @param results - The folder for the results.
 * @returns The file content.
 *
 * @internal
 */
export function renderReader(project: IUiProject, results: string): string {
    const { output, pages, pageData, fixtures, hasApi } = project;
    const test = fixtures === undefined ? PACKAGE_FIXTURES : importPath(output, fixtures);
    const hasData = existsSync(pageData);
    const names = hasApi ? '{ web, api }' : '{ web }';
    return [
        GENERATED_MARKER,
        '// Exists only while `pw-booty-strap generate-ui` runs. Delete it if that was stopped.',
        '',
        "import { test as plain } from '@playwright/test';",
        `import { PageReader } from ${quote(PACKAGE_FIXTURES)};`,
        `import { test } from ${quote(test)};`,
        `import * as pages from ${quote(importPath(output, pages))};`,
        ...(hasData
            ? [`import { PAGE_DATA } from ${quote(importPath(output, pageData))};`]
            : ['const PAGE_DATA = {};']),
        '',
        `for (const reader of PageReader.all(pages, PAGE_DATA, ${quote(results)})) {`,
        '    // Without the project fixtures, so that it works when nobody can sign in.',
        "    plain(reader.name + ' is read', ({ page }) => {",
        '        reader.describe(page);',
        '    });',
        '    test.describe(reader.name, () => {',
        '        test.use(reader.use());',
        `        test('is opened', async (${names}) => {`,
        `            await reader.visit(${names});`,
        '        });',
        '    });',
        '}',
        '',
    ].join('\n');
}

/**
 * Reads a result.
 *
 * @typeParam TResult - Its type.
 * @param path - Its absolute path.
 * @returns The result, or `undefined` when Playwright did not get that far.
 */
async function readResult<TResult>(path: string): Promise<TResult | undefined> {
    // Written by `PageReader` of this same package.
    return existsSync(path) ? (JSON.parse(await readFile(path, 'utf8')) as TResult) : undefined;
}

/**
 * Reads the page objects of a project, and opens each on the running site.
 *
 * @param project - The project's files.
 * @param configFile - The Playwright config.
 * @param playwrightProject - The Playwright project to use, or `undefined` for the first with UI tests.
 * @returns The page objects, in the order of their exports.
 * @throws An `Error` when Playwright cannot load them, or when the folder of the generated UI tests
 *   is outside the project or reached through a symbolic link.
 *
 * @internal
 */
export async function readPages(
    project: IUiProject,
    configFile: string,
    playwrightProject: string | undefined,
): Promise<readonly IReadPage[]> {
    const results = await mkdtemp(join(tmpdir(), 'pw-booty-strap-pages-'));
    // A new name each time, so that no file of the user is in the way. It keeps the usual ending.
    const file = join(project.output, `${randomUUID()}-${PAGE_READER_FILE}`);
    let isCreated = false;
    const reading: IPageReading = { file, results, project: playwrightProject };
    try {
        await assertWritablePath(project.cwd, file);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, renderReader(project, results), { encoding: 'utf8', flag: 'wx' });
        isCreated = true;
        const { output } = await runPlaywright({
            configFile,
            cwd: project.cwd,
            env: { [PAGE_READING_ENV]: JSON.stringify(reading) },
            isQuiet: true,
        });
        LOG.debug(output);
        const names = await readResult<readonly string[]>(join(results, PAGE_NAMES_FILE));
        const pages = await Promise.all(
            (names ?? []).map(async (name) => ({
                name,
                description: await readResult<IPageDescription>(
                    join(results, `${name}.description.json`),
                ),
                visit: (await readResult<IPageVisit>(join(results, `${name}.visit.json`))) ?? {
                    problem: 'Playwright could not start its test. Run with --verbose to see why.',
                },
            })),
        );
        const isRead = pages.some(({ description }) => description !== undefined);
        if (names === undefined || (names.length > 0 && !isRead)) {
            throw new Error(`Playwright could not read the page objects:\n\n${output.trim()}`);
        }
        return pages;
    } finally {
        await rm(results, { recursive: true, force: true });
        if (isCreated) {
            await assertWritablePath(project.cwd, file);
            await rm(file, { force: true });
        }
    }
}
