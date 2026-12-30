import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../lib/testing/remove-folder.ts';

/** The command as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('command.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ runGenerateUi }) => {
    process.exitCode = await runGenerateUi(process.argv.slice(3), process.argv[2]);
});`;

/** Stands in for `defineConfig`, which would need the built package. */
const configFile = (ui: string): string =>
    `export default Object.defineProperty({}, Symbol.for('pw-booty-strap.ui-settings'), { value: ${ui} });`;

/**
 * Stands in for Playwright: answers as the page reader would, from `answers.json`, or fails to load
 * the page objects when there is none.
 */
const PLAYWRIGHT = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { file, results } = JSON.parse(process.env.PW_BOOTY_STRAP_PAGES);
if (!existsSync(file) || !existsSync('answers.json')) {
    console.log("SyntaxError: Unexpected token in LoginPage.ts");
    process.exit(1);
}
for (const [name, content] of Object.entries(JSON.parse(readFileSync('answers.json', 'utf8')))) {
    writeFileSync(join(results, name), JSON.stringify(content));
}`;

let folder = '';
beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'pw-config-ui-'));
    await mkdir(join(folder, 'tests/pages'), { recursive: true });
    await writeFile(join(folder, 'package.json'), '{ "type": "module" }');
    await writeFile(join(folder, 'tests/pages/index.ts'), '');
    await writeFile(join(folder, 'on.mjs'), configFile('{}'));
    await writeFile(join(folder, 'elsewhere.mjs'), configFile("{ pages: 'src/pages.ts' }"));
    await writeFile(join(folder, 'wrong.mjs'), configFile('{ page: true }'));
    const cli = join(folder, 'node_modules/@playwright/test');
    await mkdir(cli, { recursive: true });
    await writeFile(
        join(cli, 'package.json'),
        '{ "type": "module", "exports": { "./cli": "./cli.js" } }',
    );
    await writeFile(join(cli, 'cli.js'), PLAYWRIGHT);
});
// Each test starts without answers, page data or generated tests.
beforeEach(async () => {
    for (const path of ['answers.json', 'tests/pages/page-data.ts', 'tests/generated']) {
        await removeFolder(join(folder, path));
    }
});
afterAll(async () => {
    await removeFolder(folder);
});

/** Runs the command under Node, and checks its exit code. */
function runCommand(code: number, ...argv: readonly string[]): string {
    const { status, stdout, stderr } = spawnSync('node', ['-e', RUNNER, ENTRY, folder, ...argv], {
        encoding: 'utf8',
        cwd: folder,
    });
    expect({ status, output: stdout + stderr }).toMatchObject({ status: code });
    return stdout + stderr;
}

/** Sets what a visitor to each page would see. */
async function answer(answers: Readonly<Record<string, unknown>>): Promise<void> {
    await writeFile(join(folder, 'answers.json'), JSON.stringify(answers));
}

/** The readers that are left in the folder of the generated UI tests. */
async function readersLeft(): Promise<readonly string[]> {
    const names = await readdir(join(folder, 'tests/generated/ui'));
    return names.filter((name) => name.endsWith('read-pages.ts'));
}

test('explains wrong flags, settings and paths, and shows its help', () => {
    expect(runCommand(2, '--projet', 'x')).toContain('Did you mean --project?');
    expect(runCommand(0, '--help')).toContain('Generate tests for the page objects');
    expect(runCommand(1, '--config', 'wrong.mjs')).toContain('Did you mean `pages`?');
    expect(runCommand(1, '--config', 'elsewhere.mjs')).toContain('src/pages.ts is missing.');
});

test('shows what Playwright says when it cannot load the page objects, and tidies up', async () => {
    expect(runCommand(1, '--config', 'on.mjs')).toContain('Unexpected token in LoginPage.ts');
    expect(await readersLeft()).toEqual([]);
});

test('says when no page objects are exported', async () => {
    await answer({ 'pages.json': [] });
    expect(runCommand(1, '--config', 'on.mjs')).toContain(
        'tests/pages/index.ts exports no page objects.',
    );
});

test('writes tests, says what it could not see, and then only suggests additions', async () => {
    const pages = {
        'pages.json': ['HomePage', 'DownPage', 'OptionsPage'],
        'HomePage.description.json': { parts: ['menu'] },
        'HomePage.visit.json': { parts: ['menu'], hidden: ['menu'] },
        'DownPage.description.json': { parts: ['form.save'] },
        'DownPage.visit.json': { problem: '\u001B[31mpage.goto: net::ERR_REFUSED\u001B[0m\nmore' },
        'OptionsPage.description.json': { parts: [], problem: 'options is undefined' },
        'OptionsPage.visit.json': { problem: 'options is undefined.' },
    };
    await answer(pages);

    const first = runCommand(0, '--config', 'on.mjs');

    expect(first).toContain(
        'DownPage could not be opened, so its tests may need settings: page.goto: net::ERR_REFUSED\n',
    );
    expect(first).toContain(
        'OptionsPage has no tests, because it could not be created: options is undefined. If it',
    );
    expect(first).not.toContain('add it to');
    const data = await readFile(join(folder, 'tests/pages/page-data.ts'), 'utf8');
    expect(data).toContain("hiddenAtFirst: ['menu'],");
    const down = await readFile(join(folder, 'tests/generated/ui/DownPage.spec.ts'), 'utf8');
    expect(down).toContain("'opens and shows its parts'");
    expect(existsSync(join(folder, 'tests/generated/ui/OptionsPage.spec.ts'))).toBe(false);
    expect(await readersLeft()).toEqual([]);

    const second = runCommand(0, '--config', 'on.mjs');

    expect(second).toContain('Everything is up to date.');
    expect(second).toContain('add it to tests/pages/page-data.ts:');
    expect(second).toContain("        hiddenAtFirst: ['menu'],");
    expect(await readFile(join(folder, 'tests/pages/page-data.ts'), 'utf8')).toBe(data);

    // A page object that is gone takes its tests with it.
    await answer({ ...pages, 'pages.json': ['HomePage'] });
    expect(runCommand(0, '--config', 'on.mjs')).toContain(
        `Deleted 1 file:\n  ${join('tests/generated/ui/DownPage.spec.ts')}`,
    );
});

test('names the classes that do not say where they are, and still writes page-data.ts', async () => {
    const nowhere = { parts: ['title'], hasNoAddress: true };
    await answer({
        'pages.json': ['AppPage', 'BannerBar'],
        'AppPage.description.json': nowhere,
        'BannerBar.description.json': nowhere,
        'BannerBar.visit.json': { problem: 'BannerBar does not say where it is.' },
    });

    const text = runCommand(0, '--config', 'on.mjs');

    expect(text).toContain('No tests for AppPage, BannerBar: nothing says where to find them.');
    expect(text).not.toContain('could not be opened');
    expect(await readdir(join(folder, 'tests/generated/ui'))).toEqual([]);
    // So that there is a place for `open`.
    const data = await readFile(join(folder, 'tests/pages/page-data.ts'), 'utf8');
    expect(data).not.toContain('AppPage');
});

test('says why a page with `dataFrom` has no test of an empty page, or skips its tests', async () => {
    const seen = { parts: ['title'], hidden: [], dataFrom: '/api/goods' };
    await answer({
        'pages.json': ['OnePage', 'WrongPage', 'EmptyPage'],
        'OnePage.visit.json': { ...seen, hadNoList: true },
        'OnePage.description.json': { parts: ['title'] },
        'WrongPage.visit.json': { ...seen, wasNotAsked: true },
        'EmptyPage.visit.json': { ...seen, hadNothing: true },
    });

    const text = runCommand(0, '--config', 'on.mjs');

    expect(text).toContain('the answer from /api/goods does not hold exactly one list.');
    expect(text).toContain('WrongPage never asked for /api/goods while it opened');
    expect(text).toContain('EmptyPage had nothing to show');
    const tests = async (name: string): Promise<string> =>
        readFile(join(folder, `tests/generated/ui/${name}.spec.ts`), 'utf8');
    expect(await tests('OnePage')).not.toContain('when its list is empty');
    expect(await tests('OnePage')).toContain('shows a message when its API fails');
    expect(await tests('WrongPage')).toContain('when its list is empty');
});

test('tests the pages that need a sign-in, and names those that are open to everybody', async () => {
    const seen = { parts: ['title'], hidden: [] };
    const names = ['ClosedPage', 'OpenPage', 'HelpPage', 'BrokenPage', 'KnownPage', 'PublicPage'];
    await answer({
        'pages.json': names,
        ...Object.fromEntries(names.map((name) => [`${name}.visit.json`, seen])),
        'ClosedPage.description.json': { parts: ['title'] },
        'ClosedPage.signed-out.json': { needsSignIn: true },
        'OpenPage.signed-out.json': { needsSignIn: false },
        'HelpPage.signed-out.json': { needsSignIn: false },
        'BrokenPage.signed-out.json': { problem: 'BrokenPage answered 500.' },
        // These are what `page-data.ts` says.
        'KnownPage.description.json': { parts: ['title'], needsSignIn: ['title'] },
        'PublicPage.description.json': { parts: ['title'], needsSignIn: false },
    });

    const text = runCommand(0, '--config', 'on.mjs');

    expect(text).toContain('the same parts without a sign-in: OpenPage, HelpPage. That is');
    expect(text).toContain('BrokenPage could not be opened without a sign-in');
    expect(text).toContain('in page-data.ts: BrokenPage answered 500.');
    const folderOfTests = join(folder, 'tests/generated/ui');
    const tested = await Promise.all(
        names.map(async (name) => {
            const content = await readFile(join(folderOfTests, `${name}.spec.ts`), 'utf8');
            return content.includes('needs a sign-in') ? [name] : [];
        }),
    );
    expect(tested.flat()).toEqual(['ClosedPage', 'KnownPage']);
    const data = await readFile(join(folder, 'tests/pages/page-data.ts'), 'utf8');
    expect(data).toContain('    ClosedPage: {\n        needsSignIn: true,\n    },');
});

test('finds page objects with a pattern, and says when there are none', async () => {
    await writeFile(join(folder, 'pattern.mjs'), configFile("{ pages: 'tests/views/*.page.ts' }"));
    await answer({ 'pages.json': ['HomePage'], 'HomePage.description.json': { parts: [] } });
    expect(runCommand(1, '--config', 'pattern.mjs')).toContain(
        'No file matches tests/views/*.page.ts',
    );
    await mkdir(join(folder, 'tests/views'));
    await writeFile(join(folder, 'tests/views/home.page.ts'), 'export class HomePage {}');

    expect(runCommand(0, '--config', 'pattern.mjs')).toContain(join('tests/views/index.ts'));

    expect(await readFile(join(folder, 'tests/views/index.ts'), 'utf8')).toContain(
        "export * from './home.page.js';",
    );
    expect(await readFile(join(folder, 'tests/views/page-data.ts'), 'utf8')).toContain(
        "import type * as pages from './index.js';",
    );
});

test('refuses to write the page data through a symbolic link', async () => {
    const data = join(folder, 'tests/pages/page-data.ts');
    // A link to nothing, which would otherwise count as a missing file.
    await symlink(join(folder, 'missing'), data, 'junction');
    await answer({ 'pages.json': ['HomePage'], 'HomePage.description.json': { parts: [] } });

    expect(runCommand(1, '--config', 'on.mjs')).toContain(
        'Refusing to write through the symbolic link',
    );
});
