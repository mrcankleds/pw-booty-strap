// Renders `page-data.ts`, which is written once and then belongs to the user.

import { dirname } from 'node:path';
import { importPath, quote } from '../../generate/index.ts';
import { pageSettings } from './emit-page-tests.ts';
import { PACKAGE_FIXTURES, type IUiProject } from '../project-files.ts';
import type { IReadPage } from '../read/index.ts';

/**
 * Renders what is known about one page object.
 *
 * @param page - The page object.
 * @returns The lines: settings, or a comment about a page that did not open.
 */
function pageLines(page: IReadPage): readonly string[] {
    const { name, signedOut, visit } = page;
    if (visit.sentTo !== undefined) {
        return [
            `// ${name} sent the visitor to ${visit.sentTo}. If it is for somebody else, say who:`,
            `// ${name}: { identity: { ui: '…' } },`,
        ];
    }
    return visit.problem === undefined
        ? pageSettings(name, visit, signedOut)
        : [`// ${name} could not be opened when this file was written.`];
}

/**
 * Renders the first `page-data.ts` of a project.
 *
 * @param project - The project's files.
 * @param pages - The page objects.
 * @returns The file content.
 *
 * @internal
 */
export function renderPageData(project: IUiProject, pages: readonly IReadPage[]): string {
    const folder = dirname(project.pageData);
    const { fixtures } = project;
    const lines = pages.flatMap(pageLines);
    return [
        '// What the generated UI tests cannot know about your pages. It is written once, and is yours to edit.',
        '// Changes count at once. Run `pw-booty-strap generate-ui` again after adding a page object or changing its API.',
        '',
        ...(fixtures === undefined
            ? [`import type { TPageData, test } from ${quote(PACKAGE_FIXTURES)};`]
            : [
                  `import type { TPageData } from ${quote(PACKAGE_FIXTURES)};`,
                  `import type { test } from ${quote(importPath(folder, fixtures))};`,
              ]),
        `import type * as pages from ${quote(importPath(folder, project.pages))};`,
        '',
        '/**',
        ' * Settings for each page object, all optional: which parts are hidden at first, who opens the page,',
        ' * where its data comes from, which tests to skip, and more. Your editor lists every setting with what it',
        ' * does, and completes the names of pages and parts. They are also in the guide:',
        ' * https://mrcankleds.github.io/pw-booty-strap/docs/generated-ui-tests#your-settings',
        ' */',
        'export const PAGE_DATA: TPageData<typeof pages, typeof test> = {',
        ...lines.map((line) => `    ${line}`),
        '};',
        '',
    ].join('\n');
}
