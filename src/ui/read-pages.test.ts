import { afterEach, beforeEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IUiProject } from './project-files.ts';
import { readPages } from './read-pages.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

let root = '';
beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'pb-read-pages-'));
    await writeFile(join(root, 'package.json'), '{}');
});
afterEach(async () => {
    await removeFolder(root);
});

/** Puts a script in the place of Playwright. It knows where the results go as `results`. */
async function standIn(script: string): Promise<void> {
    const folder = join(root, 'node_modules/@playwright/test');
    await mkdir(folder, { recursive: true });
    await writeFile(
        join(folder, 'package.json'),
        '{ "type": "module", "exports": { "./cli": "./cli.js" } }',
    );
    await writeFile(
        join(folder, 'cli.js'),
        `import { existsSync, writeFileSync } from 'node:fs';
        const { file, results, project } = JSON.parse(process.env.PW_BOOTY_STRAP_PAGES);
        const write = (name, value) => writeFileSync(results + '/' + name, JSON.stringify(value));
        ${script}`,
    );
}

/** The folder of the generated UI tests. */
const outputFolder = (): string => join(root, 'tests/generated/ui');

/** The files in that folder. */
const outputFiles = async (): Promise<string[]> =>
    existsSync(outputFolder()) ? readdir(outputFolder()) : [];

/** Reads the page objects. */
async function read(playwrightProject?: string) {
    const project: IUiProject = {
        cwd: root,
        testDir: join(root, 'tests'),
        pages: join(root, 'tests/pages/index.ts'),
        pageData: join(root, 'tests/pages/page-data.ts'),
        fixtures: undefined,
        output: outputFolder(),
        apiTests: join(root, 'tests/generated/api'),
        hasApi: false,
        accessibility: true,
        lighthouse: true,
        smallScreens: true,
        ignoredLinks: [],
        signIn: true,
        apiData: true,
    };
    return readPages(project, 'playwright.config.ts', playwrightProject);
}

test('gives what Playwright found, in the order of the exports', async () => {
    await standIn(`
        write('pages.json', ['ShopPage', 'AboutPage']);
        write('AboutPage.description.json', { parts: [] });
        write('ShopPage.description.json', { parts: ['basket'] });
        write('ShopPage.visit.json', { hidden: [String(existsSync(file)), project] });
    `);

    expect(await read('chromium')).toEqual([
        {
            name: 'ShopPage',
            description: { parts: ['basket'] },
            visit: { hidden: ['true', 'chromium'] },
        },
        {
            name: 'AboutPage',
            description: { parts: [] },
            visit: {
                problem: 'Playwright could not start its test. Run with --verbose to see why.',
            },
        },
    ]);
    expect(await outputFiles()).toEqual([]);
});

test.each([
    ['loads nothing', ''],
    ['reads none of them', "write('pages.json', ['ShopPage']);"],
])('repeats what Playwright printed when it %s', async (_when, script) => {
    await standIn(`${script} console.error('SyntaxError in ShopPage.ts'); process.exitCode = 1;`);

    await expect(read()).rejects.toThrow(
        'Playwright could not read the page objects:\n\nSyntaxError in ShopPage.ts',
    );
    expect(await outputFiles()).toEqual([]);
});

test('leaves a file of the user that is named like the reader as it was', async () => {
    await mkdir(outputFolder(), { recursive: true });
    await writeFile(join(outputFolder(), 'read-pages.ts'), 'mine');
    await standIn("write('pages.json', []);");

    await read();

    expect(await outputFiles()).toEqual(['read-pages.ts']);
    expect(await readFile(join(outputFolder(), 'read-pages.ts'), 'utf8')).toBe('mine');
});

test('refuses a symbolic link in place of the output folder, and writes nothing', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'pb-outside-'));
    try {
        await mkdir(join(root, 'tests/generated'), { recursive: true });
        await symlink(outside, outputFolder(), 'junction');
        await standIn("write('pages.json', []);");

        await expect(read()).rejects.toThrow('Refusing to write through the symbolic link');
        expect(await readdir(outside)).toEqual([]);
    } finally {
        await removeFolder(outside);
    }
});
