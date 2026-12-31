// Renders the first tests of a page object in Python, for pytest with `pytest-playwright`.

import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { IPageLook } from '../../../../lib/page-draft.ts';
import { shownPath } from '../../../project-files.ts';
import { pythonFileName } from '../../naming.ts';
import { attributesOf, isPythonName, literal } from './emit-python-draft.ts';

/**
 * Where the tests of page objects go, and what they need.
 *
 * @internal
 */
export interface IPythonTests {
    /** The absolute folder of the tests. */
    readonly folder: string;
    /** The package that has the page objects, such as `pages`, or nothing when it is no package. */
    readonly package: string;
    /** The login to open the pages with, relative to the project root. */
    readonly storageState: string | undefined;
}

/**
 * Finds the folder that pytest imports from: the first one, from that of the tests upwards, that is not
 * a package.
 *
 * @param folder - The folder of the tests.
 * @returns The folder.
 */
function importRoot(folder: string): string {
    const parent = dirname(folder);
    return existsSync(join(folder, '__init__.py')) && parent !== folder
        ? importRoot(parent)
        : folder;
}

/**
 * Decides where the tests of page objects go: beside the folder of the page objects.
 *
 * @param cwd - The project root.
 * @param pages - The absolute folder of the page objects.
 * @param storageState - The path of the login to open the pages with, from the project root.
 * @returns The place, or why a test cannot import from the folder.
 *
 * @internal
 */
export function planTests(
    cwd: string,
    pages: string,
    storageState: string | undefined,
): IPythonTests | string {
    const folder = pages === resolve(cwd) ? pages : dirname(pages);
    const packages = relative(importRoot(folder), pages)
        .split(sep)
        .filter((name) => name !== '');
    const wrong = packages.find((name) => !isPythonName(name));
    return wrong === undefined
        ? {
              folder,
              package: packages.join('.'),
              storageState:
                  storageState === undefined
                      ? undefined
                      : shownPath(cwd, resolve(cwd, storageState)),
          }
        : `Python cannot import from a folder called "${wrong}", so --tests needs another --folder, such as tests/pages.`;
}

/** Measures how far the page can be scrolled sideways. A page may adapt itself in the next frame. */
const SIDEWAYS_SCROLL = `SIDEWAYS_SCROLL = """async () => {
    const nextFrame = () => new Promise(requestAnimationFrame);
    await nextFrame();
    await nextFrame();
    const { body, documentElement: root } = document;
    const isCut = [root, body].some((element) =>
        /hidden|clip/.test(getComputedStyle(element).overflowX));
    return isCut ? 0 : root.scrollWidth - root.clientWidth;
}"""`;

/**
 * Renders the tests of a page object: it opens and shows its parts, and it fits on a small screen.
 *
 * @param className - The name of the page object.
 * @param look - What was on the page.
 * @param tests - What the tests need.
 * @returns The file content.
 *
 * @internal
 */
export function renderPythonTests(className: string, look: IPageLook, tests: IPythonTests): string {
    const { storageState } = tests;
    const { parts } = attributesOf(look);
    const page = pythonFileName(className).replace(/\.py$/u, '');
    const module = [tests.package, page].filter((name) => name !== '').join('.');
    // Not `page`, which is the browser page.
    const name = page === 'page' ? 'drafted_page' : page;
    const shown = parts.map((part) => `    expect(${name}.${part}).to_be_visible()`);
    // Playwright has a `Page` too.
    const imported = className === 'Page' ? 'DraftedPage' : className;
    const open = [`    ${name} = ${imported}(page)`, `    ${name}.goto()`];
    return [
        ...(storageState === undefined ? [] : ['import pytest']),
        'from playwright.sync_api import Page, expect',
        '',
        `from ${module} import ${imported === className ? className : `${className} as ${imported}`}`,
        '',
        '# First tests, written once by `pw-booty-strap draft`. They are yours to edit.',
        ...(storageState === undefined
            ? []
            : [
                  '',
                  '# The saved login. The path is from the folder that you run pytest in.',
                  'pytestmark = pytest.mark.browser_context_args(',
                  `    storage_state=${literal(storageState)}`,
                  ')',
              ]),
        '',
        '# How many pixels the page can be scrolled sideways.',
        SIDEWAYS_SCROLL,
        '',
        '',
        `def test_${page}_opens_and_shows_its_parts(page: Page) -> None:`,
        ...open,
        '',
        ...shown,
        '',
        '',
        `def test_${page}_fits_on_a_small_screen(page: Page) -> None:`,
        ...open,
        // The page is made small when it is complete, because a small one may hide this part.
        ...shown.slice(0, 1),
        '',
        '    # The width that WCAG 1.4.10 asks for.',
        '    page.set_viewport_size({"width": 320, "height": 640})',
        '',
        '    # One pixel can be a matter of rounding.',
        '    assert page.evaluate(SIDEWAYS_SCROLL) <= 1, "The page scrolls sideways"',
        '',
    ].join('\n');
}
