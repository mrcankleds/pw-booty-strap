// Renders the generated test of links and images, one file for all page objects.

import { GENERATED_MARKER, importPath, quote } from '../../generate/index.ts';
import { testImports } from './emit-page-tests.ts';
import { shownPath, type IUiProject } from '../project-files.ts';

/**
 * The name of the file. No page object can have the same one, because of the hyphens.
 *
 * @internal
 */
export const LINK_TESTS_FILE = 'links-and-images.spec.ts';

/**
 * Renders a list with an entry on each line.
 *
 * @param before - What comes before it.
 * @param entries - The entries.
 * @param after - What comes after it.
 * @returns The lines.
 */
function listLines(before: string, entries: readonly string[], after: string): readonly string[] {
    return [before, ...entries.map((entry) => `    ${entry},`), after];
}

/**
 * Renders the test that the links and images of all page objects work.
 *
 * @param project - The project's files.
 * @param ignore - The paths to leave alone.
 * @param names - The names of the page objects.
 * @returns The file content.
 *
 * @internal
 */
export function renderLinkTests(
    project: IUiProject,
    ignore: readonly string[],
    names: readonly string[],
): string {
    const { cwd, output, pages, pageData, fixtures } = project;
    const values = project.hasApi ? '{ web, api }' : '{ web }';
    return [
        GENERATED_MARKER,
        `// Regenerate with \`pw-booty-strap generate-ui\`. Leave out a page in ${shownPath(cwd, pageData)}.`,
        '',
        ...testImports('LinkTests', output, fixtures),
        ...listLines('import {', names, `} from ${quote(importPath(output, pages))};`),
        `import { PAGE_DATA } from ${quote(importPath(output, pageData))};`,
        '',
        ...listLines('const PAGES = {', names, '};'),
        '',
        '// Paths to leave alone, from `ui.links.ignore` in your Playwright config.',
        ...(ignore.length === 0
            ? ['const IGNORE: readonly string[] = [];']
            : listLines('const IGNORE = [', ignore.map(quote), '];')),
        '',
        '// One test for each visitor that opens pages, which is one test for most projects.',
        'for (const links of LinkTests.all(PAGES, PAGE_DATA, { ignore: IGNORE })) {',
        '    test.describe(() => {',
        '        test.use(links.use());',
        '',
        `        test(links.title, { tag: links.tags() }, async (${values}) => {`,
        `            const found = await links.collect(${values});`,
        '',
        '            await links.expectToWork(found);',
        '        });',
        '    });',
        '}',
        '',
    ].join('\n');
}
