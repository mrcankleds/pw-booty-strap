import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ILoadedUiSettings } from '../generate/index.ts';
import { findUiProject, shownPath } from './project-files.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

let root = '';
beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'pb-ui-files-'));
    await mkdir(join(root, 'tests/pages'), { recursive: true });
    await mkdir(join(root, 'tests/api'));
    await writeFile(join(root, 'tests/pages/index.ts'), '');
    await writeFile(join(root, 'tests/api/index.ts'), '');
    await writeFile(join(root, 'tests/fixtures.ts'), '');
});
afterAll(async () => {
    await removeFolder(root);
});

/** Finds the files of a project whose config says this. */
function find(change: Partial<ILoadedUiSettings> = {}) {
    const loaded = {
        ui: undefined,
        apis: [],
        apiOutput: 'tests/api',
        testDir: join(root, 'tests'),
    };
    return findUiProject({ ...loaded, ...change }, 'playwright.config.ts', root);
}

test('a project without settings has the default files and every kind of test', () => {
    expect(find()).toEqual({
        cwd: root,
        testDir: join(root, 'tests'),
        pages: join(root, 'tests/pages/index.ts'),
        pattern: undefined,
        pageData: join(root, 'tests/pages/page-data.ts'),
        fixtures: undefined,
        output: join(root, 'tests/generated/ui'),
        apiTests: join(root, 'tests/generated/api'),
        hasApi: false,
        // Not `lighthouse`, which this project does not have.
        kinds: new Set(['accessibility', 'smallScreens', 'keyboard', 'links', 'signIn', 'apiData']),
    });
});

test('the `test` is that of the APIs, unless the settings name one', () => {
    expect(find({ apis: ['shop'] })).toMatchObject({
        hasApi: true,
        fixtures: join(root, 'tests/api/index.ts'),
    });
    expect(find({ apis: ['shop'], ui: { fixtures: 'tests/fixtures.ts' } })).toMatchObject({
        fixtures: join(root, 'tests/fixtures.ts'),
    });
});

test('a kind of test that the settings turn off is left out, and no other', () => {
    expect([...find({ ui: { accessibility: false, signIn: false } }).kinds]).toEqual([
        'smallScreens',
        'keyboard',
        'links',
        'apiData',
    ]);
});

test('small screen and accessibility options enable their tests', () => {
    expect([
        ...find({ ui: { smallScreens: { width: 375 }, accessibility: { failOn: 'never' } } }).kinds,
    ]).toContain('smallScreens');
    expect(find({ ui: { accessibility: { failOn: 'never' } } }).kinds.has('accessibility')).toBe(
        true,
    );
});

test('Lighthouse tests are on once the project has Lighthouse, or when the settings say so', async () => {
    const hasLighthouse = (ui?: unknown) => find({ ui }).kinds.has('lighthouse');
    expect(hasLighthouse()).toBe(false);
    expect(hasLighthouse({ lighthouse: true })).toBe(true);
    expect(hasLighthouse({ lighthouse: { mobile: false } })).toBe(true);

    const folder = join(root, 'node_modules/lighthouse');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'package.json'), '{ "name": "lighthouse", "main": "index.js" }');
    await writeFile(join(folder, 'index.js'), '');

    expect(hasLighthouse()).toBe(true);
    expect(hasLighthouse({ lighthouse: false })).toBe(false);
    await removeFolder(join(root, 'node_modules'));
});

test('a missing file is named, with what to do about it', () => {
    expect(() => find({ ui: { pages: 'src/pages.ts' } })).toThrow('src/pages.ts is missing.');
    expect(() => find({ ui: { fixtures: 'tests/none.ts' } })).toThrow(
        'tests/none.ts, which `ui.fixtures` in playwright.config.ts names, is missing.',
    );
    expect(() => find({ apis: ['shop'], apiOutput: 'src/api' })).toThrow(
        'src/api/index.ts is missing. Run `pw-booty-strap generate-api` first.',
    );
});

test('a pattern gives the file with the exports, which need not be there yet', () => {
    expect(find({ ui: { pages: 'src/views/**/*Page.tsx' } })).toMatchObject({
        pages: join(root, 'src/views/index.ts'),
        pageData: join(root, 'src/views/page-data.ts'),
        pattern: { folder: 'src/views/', isDeep: true, start: '', end: 'Page.tsx' },
    });
    expect(find({ ui: { pages: './e2e/*.page.js' } }).pages).toBe(join(root, 'e2e/index.js'));
});

test('a path is shown from the project root', () => {
    expect(shownPath(root, join(root, 'tests', 'pages', 'index.ts'))).toBe('tests/pages/index.ts');
});

test('the test of links is on unless disabled', () => {
    const hasLinks = (links: unknown): boolean => find({ ui: { links } }).kinds.has('links');

    expect(hasLinks(true)).toBe(true);
    expect(hasLinks({})).toBe(true);
    expect(hasLinks({ ignore: ['/old/*'] })).toBe(true);
    expect(hasLinks(false)).toBe(false);
});
