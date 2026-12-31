import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../../../lib/testing/remove-folder.ts';
import { planTests, renderPythonTests } from './emit-python-tests.ts';

const LOOK = {
    path: '/login',
    areas: [
        {
            role: 'region',
            name: 'Account',
            scoped: true,
            parts: [
                { role: 'textbox', name: 'Email' },
                { role: 'button', name: 'From' },
            ],
        },
    ],
    leftOut: {},
} as const;

let folder = '';
beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'pw-python-tests-'));
});
afterEach(async () => {
    await removeFolder(folder);
});

test('checks that each part shows, by the names of the draft, and a small screen', () => {
    const tests = { folder, package: 'pages', storageState: undefined };

    const text = renderPythonTests('LoginPage', LOOK, tests);

    expect(text).toStartWith(
        'from playwright.sync_api import Page, expect\n\nfrom pages.login_page import LoginPage\n',
    );
    // The area is not a part, and `from` is a word of Python.
    expect(text).toContain(`def test_login_page_opens_and_shows_its_parts(page: Page) -> None:
    login_page = LoginPage(page)
    login_page.goto()

    expect(login_page.email).to_be_visible()
    expect(login_page.from_button).to_be_visible()

`);
    expect(text).toContain('def test_login_page_fits_on_a_small_screen(page: Page) -> None:');
    expect(text).not.toContain('pytest');
});

test('opens the page with the saved login', () => {
    const tests = { folder, package: 'pages', storageState: 'tests/state.json' };

    const text = renderPythonTests('LoginPage', LOOK, tests);

    expect(text).toStartWith('import pytest\n');
    expect(text).toContain('browser_context_args(\n    storage_state="tests/state.json"\n)');
});

test('keeps a page object called Page apart from that of Playwright', () => {
    const tests = { folder, package: '', storageState: undefined };

    const text = renderPythonTests('Page', LOOK, tests);

    expect(text).toContain('from page import Page as DraftedPage\n');
    expect(text).toContain('    drafted_page = DraftedPage(page)\n');
});

test('puts tests beside the folder of the page objects, and imports as pytest does', async () => {
    const pages = join(folder, 'tests/pages');
    expect(planTests(folder, pages, 'state.json')).toEqual({
        folder: join(folder, 'tests'),
        package: 'pages',
        storageState: 'state.json',
    });

    // In a package, pytest imports from the folder above it.
    await mkdir(join(folder, 'tests'));
    await writeFile(join(folder, 'tests/__init__.py'), '');
    expect(planTests(folder, pages, undefined)).toMatchObject({ package: 'tests.pages' });

    expect(planTests(folder, folder, undefined)).toMatchObject({ folder, package: '' });
});

test.each(['my pages', 'class', '2026'])('says that Python cannot import from "%s"', (name) => {
    expect(planTests(folder, join(folder, name), undefined)).toContain(
        `Python cannot import from a folder called "${name}"`,
    );
});
