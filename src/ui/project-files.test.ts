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
        // Not `lighthouse`, which this project does not have.
        kinds: new Set(['accessibility', 'smallScreens', 'links', 'signIn', 'apiData']),
        ignoredLinks: [],
        smallScreenWidth: 320,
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
        'links',
        'apiData',
    ]);
});

test('a small screen is as wide as the settings say', () => {
    expect(find({ ui: { smallScreens: { width: 375 } } }).smallScreenWidth).toBe(375);
    for (const smallScreens of [true, false, {}]) {
        expect(find({ ui: { smallScreens } }).smallScreenWidth).toBe(320);
    }
    expect(find({ ui: { smallScreens: { width: 375 } } }).kinds.has('smallScreens')).toBe(true);
});

test('Lighthouse tests are on once the project has Lighthouse, or when the settings say so', async () => {
    const hasLighthouse = (ui?: unknown) => find({ ui }).kinds.has('lighthouse');
    expect(hasLighthouse()).toBe(false);
    expect(hasLighthouse({ lighthouse: true })).toBe(true);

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

test('a path is shown from the project root', () => {
    expect(shownPath(root, join(root, 'tests', 'pages', 'index.ts'))).toBe('tests/pages/index.ts');
});

test('the test of links is on, off, or leaves paths alone', () => {
    const read = (links: unknown) => {
        const { ignoredLinks, kinds } = find({ ui: { links } });
        return { ignoredLinks, isOn: kinds.has('links') };
    };

    expect(read(true)).toEqual({ ignoredLinks: [], isOn: true });
    expect(read({})).toEqual({ ignoredLinks: [], isOn: true });
    expect(read({ ignore: ['/old/*'] })).toEqual({ ignoredLinks: ['/old/*'], isOn: true });
    expect(read(false)).toEqual({ ignoredLinks: [], isOn: false });
});
