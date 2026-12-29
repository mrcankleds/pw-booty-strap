// Has Playwright read the page objects, in a temporary test file.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GENERATED_MARKER, importPath, quote } from '../../generate/index.ts';
import {
    PAGE_NAMES_FILE,
    type IPageDescription,
    type IPageVisit,
    type ISignedOutVisit,
} from '../../lib/settings/index.ts';
import { PACKAGE_FIXTURES, type IUiProject } from '../project-files.ts';
import { readResult, runTemporaryTest } from './temporary-test.ts';

/** A page object, and what a visitor saw when it was opened. */
export interface IReadPage {
    /** The name that it is exported with. */
    readonly name: string;
    /** What the class says, or `undefined` when it could not be read. */
    readonly description: IPageDescription | undefined;
    /** What a visitor saw. */
    readonly visit: IPageVisit;
    /** What a visitor without a sign-in saw, or `undefined` when there was nothing to compare. */
    readonly signedOut?: ISignedOutVisit | undefined;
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
    const { output, pages, pageData, fixtures, hasApi, kinds } = project;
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
        ...(kinds.has('signIn') ? [`            await reader.visitSignedOut(${names});`] : []),
        '        });',
        '    });',
        '}',
        '',
    ].join('\n');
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
    const { cwd, output: folder } = project;
    const render = (results: string): string => renderReader(project, results);
    return runTemporaryTest(
        { cwd, folder, configFile, project: playwrightProject, render },
        async (results, output) => {
            const names = await readResult<readonly string[]>(join(results, PAGE_NAMES_FILE));
            const pages = await Promise.all(
                (names ?? []).map(async (name) => ({
                    name,
                    description: await readResult<IPageDescription>(
                        join(results, `${name}.description.json`),
                    ),
                    visit: (await readResult<IPageVisit>(join(results, `${name}.visit.json`))) ?? {
                        problem:
                            'Playwright could not start its test. Run with --verbose to see why.',
                    },
                    signedOut: await readResult<ISignedOutVisit>(
                        join(results, `${name}.signed-out.json`),
                    ),
                })),
            );
            const isRead = pages.some(({ description }) => description !== undefined);
            if (names === undefined || (names.length > 0 && !isRead)) {
                throw new Error(`Playwright could not read the page objects:\n\n${output.trim()}`);
            }
            return pages;
        },
    );
}
