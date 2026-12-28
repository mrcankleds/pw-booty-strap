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
        pageData: join(root, 'tests/pages/page-data.ts'),
        fixtures: undefined,
        output: join(root, 'tests/generated/ui'),
        apiTests: join(root, 'tests/generated/api'),
        hasApi: false,
        accessibility: true,
        lighthouse: false,
        smallScreens: true,
        ignoredLinks: [],
        signIn: true,
        apiData: true,
    });
});

test('the `test` is that of the APIs, unless the settings name one', () => {
    expect(find({ apis: ['shop'] })).toMatchObject({
        hasApi: true,
        fixtures: join(root, 'tests/api/index.ts'),
    });
    expect(
        find({ apis: ['shop'], ui: { fixtures: 'tests/fixtures.ts', accessibility: false } }),
    ).toMatchObject({ fixtures: join(root, 'tests/fixtures.ts'), accessibility: false });
});

test('Lighthouse tests are on once the project has Lighthouse, or when the settings say so', async () => {
    expect(find()).toMatchObject({ lighthouse: false });
    expect(find({ ui: { lighthouse: true } })).toMatchObject({ lighthouse: true });

    const folder = join(root, 'node_modules/lighthouse');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'package.json'), '{ "name": "lighthouse", "main": "index.js" }');
    await writeFile(join(folder, 'index.js'), '');

    expect(find()).toMatchObject({ lighthouse: true });
    expect(find({ ui: { lighthouse: false } })).toMatchObject({ lighthouse: false });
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

test('a path is shown from the project root', () => {
    expect(shownPath(root, join(root, 'tests', 'pages', 'index.ts'))).toBe('tests/pages/index.ts');
});

test('the test of links is on, off, or leaves paths alone', () => {
    const ignoredBy = (links: unknown) => find({ ui: { links } }).ignoredLinks;

    expect(ignoredBy(true)).toEqual([]);
    expect(ignoredBy({})).toEqual([]);
    expect(ignoredBy({ ignore: ['/old/*'] })).toEqual(['/old/*']);
    expect(ignoredBy(false)).toBeUndefined();
});
