import { beforeEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UI_SETTINGS_KEY } from '../../lib/settings/index.ts';
import { fakeConfig, installFakePlaywright } from '../../lib/testing/fake-playwright.ts';
import { runExport } from '../../lib/testing/run-export.ts';
import { temporaryFolder } from '../../lib/testing/temporary-folder.ts';

/** The text of a config file with these UI settings. */
const configFile = (ui: string): string => fakeConfig(UI_SETTINGS_KEY, ui);

/**
 * Stands in for Playwright: keeps the test file that it is given, and answers from `look.json`, which
 * holds what is on each page in turn, or from `links.json`. It fails when there is none.
 */
const PLAYWRIGHT = `import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { file, results } = JSON.parse(process.env.PW_BOOTY_STRAP_PAGES);
copyFileSync(file, 'given.txt');
const name = readFileSync(file, 'utf8').includes('PageReader.links(') ? 'links.json' : 'look.json';
if (existsSync(name)) JSON.parse(readFileSync(name, 'utf8')).forEach((seen, index) => {
    mkdirSync(join(results, String(index)), { recursive: true });
    writeFileSync(join(results, String(index), name), JSON.stringify(seen));
});
else console.log('SyntaxError: Unexpected token in fixtures.ts');`;

const LOOK = {
    path: '/login',
    areas: [{ role: 'form', parts: [{ role: 'button', name: 'Sign in' }] }],
    leftOut: { repeated: 3, unnamed: 1 },
};

let folder = '';
beforeEach(async () => {
    folder = await temporaryFolder('pw-draft-');
    await installFakePlaywright(folder, PLAYWRIGHT);
    await mkdir(join(folder, 'tests'));
    const files = {
        'package.json': '{ "type": "module" }',
        'playwright.config.mjs': configFile('{}'),
    };
    for (const [name, text] of Object.entries(files)) {
        await writeFile(join(folder, name), text);
    }
});

/** Runs the command under Node, and checks its exit code. */
async function draft(expected: number, ...argv: readonly string[]): Promise<string> {
    const command = new URL('command.ts', import.meta.url);
    const { code, stdout, stderr } = await runExport(command, 'runDraft', [argv, folder], folder);
    expect({ code, output: stdout + stderr }).toMatchObject({ code: expected });
    return stdout + stderr;
}

/** Sets what is on each page that is opened. */
async function answer(...looks: readonly object[]): Promise<void> {
    await writeFile(join(folder, 'look.json'), JSON.stringify(looks));
}

/** Has the config find the page objects with a pattern. */
async function usePattern(): Promise<void> {
    await writeFile(
        join(folder, 'playwright.config.mjs'),
        configFile("{ pages: 'tests/pages/*.page.ts' }"),
    );
}

/** Writes the file that exports the page objects. */
async function writePages(text: string): Promise<void> {
    await mkdir(join(folder, 'tests/pages'));
    await writeFile(join(folder, 'tests/pages/index.ts'), text);
}

test('writes one file, and says what is left to do', async () => {
    await answer(LOOK);

    const text = await draft(0, '/login');

    expect(text).toContain('Wrote 1 file:');
    expect(text).toContain('2. Edit tests/pages/LoginPage.ts:');
    expect(text).toContain(
        'Left out of tests/pages/LoginPage.ts:\n  3 inside lists and tables\n  1 without an accessible name',
    );
    expect(text).toContain(
        "Create tests/pages/index.ts with this line:\n       export { LoginPage } from './LoginPage.js';",
    );
    expect(await readFile(join(folder, 'tests/pages/LoginPage.ts'), 'utf8')).toContain(
        "signIn: button('Sign in'),",
    );
    // Neither the temporary test nor the export line is left behind.
    expect((await readdir(join(folder, 'tests'))).sort()).toEqual(['pages']);
    expect(await readdir(join(folder, 'tests/pages'))).toEqual(['LoginPage.ts']);
});

test('leaves the file with the exports alone, and names the draft like the others', async () => {
    const pages = "export { HomePage } from './home.page.js';\n";
    await writePages(pages);
    await writeFile(join(folder, 'tests/pages/home.page.ts'), '');
    await answer(LOOK);

    const text = await draft(0, '/login', '--name', 'SignInPage');

    expect(text).toContain(
        "Add this line to tests/pages/index.ts:\n       export { SignInPage } from './sign-in.page.js';",
    );
    expect(await readFile(join(folder, 'tests/pages/index.ts'), 'utf8')).toBe(pages);
    expect(existsSync(join(folder, 'tests/pages/sign-in.page.ts'))).toBe(true);
});

test('writes JavaScript for a project that has its page objects in JavaScript', async () => {
    await writePages('');
    await writeFile(join(folder, 'tests/pages/index.cjs'), 'module.exports = {};');
    await writeFile(
        join(folder, 'playwright.config.mjs'),
        configFile("{ pages: 'tests/pages/index.cjs' }"),
    );
    await answer(LOOK);

    expect(await draft(0, '/login')).toContain(
        "module.exports.LoginPage = require('./LoginPage.cjs').LoginPage;",
    );
    expect(existsSync(join(folder, 'tests/pages/LoginPage.cjs'))).toBe(true);
});

test('writes nothing over a file or a name that is there, without opening the page', async () => {
    await writePages("export { LoginPage } from './login.js';\n");
    await writeFile(join(folder, 'tests/pages/HelpPage.ts'), 'mine');
    await answer(LOOK);

    expect(await draft(1, '/login')).toContain('tests/pages/index.ts has a LoginPage already');
    expect(await draft(1, '/help')).toContain('tests/pages/HelpPage.ts exists already');
    expect(await readFile(join(folder, 'tests/pages/HelpPage.ts'), 'utf8')).toBe('mine');
    expect(existsSync(join(folder, 'given.txt'))).toBe(false);
});

test('opens the page as the given identity, with the fixtures of the project', async () => {
    await writeFile(join(folder, 'tests/fixtures.ts'), '');
    await writeFile(
        join(folder, 'playwright.config.mjs'),
        configFile("{ fixtures: 'tests/fixtures.ts' }"),
    );
    await answer(LOOK);

    await draft(0, "/it's", '--identity', 'courier', '--name', 'ItPage');

    const given = await readFile(join(folder, 'given.txt'), 'utf8');
    expect(given).toContain("import { test } from './fixtures.js';");
    expect(given).toContain("test.use({ identity: { ui: 'courier' } });");
    expect(given).toContain(String.raw`{ address: '/it\'s', baseURL }`);
});

test.each([
    [{ sentTo: '/login' }, '/account sent the visitor to /login, so nothing was written.'],
    [{ status: 404 }, '/account answered 404, so nothing was written.'],
    [
        { problem: 'page.goto: net::ERR_REFUSED\nmore' },
        'could not be opened: page.goto: net::ERR_REFUSED\nStart your site first',
    ],
    [{ path: '/account', areas: [], leftOut: {} }, 'shows nothing that a draft can name'],
])('explains %j', async (look, message) => {
    await answer(look);

    expect(await draft(1, '/account')).toContain(message);
    expect(existsSync(join(folder, 'tests/pages'))).toBe(false);
});

test('shows what Playwright says when the test cannot start, and tidies up', async () => {
    expect(await draft(1, '/login')).toContain('Unexpected token in fixtures.ts');
    expect(await readdir(join(folder, 'tests'))).toEqual([]);
});

test('explains wrong arguments, and shows its help', async () => {
    expect(await draft(0, '--help')).toContain('Usage: pw-booty-strap draft <address...>');
    expect(await draft(2)).toContain('Give one or more addresses');
    expect(await draft(2, '/a', '/b', '--name', 'APage')).toContain('Leave out --name');
    expect(await draft(2, '/a', '/17')).toContain('/17 gives no name for its page object.');
    expect(await draft(2, '--links', '/a', '/b')).toContain('With --links, give one address');
    expect(await draft(2, '/a', '--nam', 'X')).toContain('Did you mean --name?');
    expect(await draft(2, '/17')).toContain('Name the page object with --name.');
    expect(await draft(2, '/a', '--name', '../Evil')).toContain(
        'Name the page object with --name.',
    );
    expect(await draft(2, 'C:/Program Files/Git/login')).toContain('leave out the first /');
    expect(await draft(2, 'http://[')).toContain('That is not an address.');
    expect(await draft(2, 'file:///etc/passwd')).toContain('must start with http:// or https://');
    const secret = await draft(2, 'https://sam:hunter2@example.com/');
    expect(secret).toContain('Leave the user name and password out');
    expect(secret).not.toContain('hunter2');
});

test('drafts several pages in one run, and writes the file with the exports', async () => {
    await usePattern();
    await answer(LOOK, { ...LOOK, path: '/basket', leftOut: {} });

    const text = await draft(0, '/login', '/basket');

    expect(text).toContain('Wrote 3 files:');
    expect(text).toContain('1. Edit each draft:');
    expect(text).not.toContain('this line');
    expect(await readFile(join(folder, 'tests/pages/index.ts'), 'utf8')).toBe(
        "// Generated by `pw-booty-strap`. DO NOT EDIT.\nexport * from './basket.page.js';\nexport * from './login.page.js';\n",
    );
    expect(await readFile(join(folder, 'tests/pages/basket.page.ts'), 'utf8')).toContain(
        'class BasketPage',
    );
});

test('prints the line of each draft for a file with exports that the user writes', async () => {
    await answer(LOOK, LOOK);

    expect(await draft(0, '/login', '/basket')).toContain(
        "with these lines:\n       export { LoginPage } from './LoginPage.js';\n       export { BasketPage } from './BasketPage.js';",
    );
});

test('a page that cannot be seen does not stop the others, but the command fails', async () => {
    await usePattern();
    await answer({ status: 404 }, LOOK);

    const text = await draft(1, '/lost', '/login');

    expect(text).toContain('/lost answered 404');
    expect((await readdir(join(folder, 'tests/pages'))).sort()).toEqual([
        'index.ts',
        'login.page.ts',
    ]);
});

test('names everything that is in the way before it opens a page', async () => {
    await usePattern();
    await mkdir(join(folder, 'tests/pages'));
    await writeFile(
        join(folder, 'tests/pages/shop.page.ts'),
        'export class HelpPage {}\nexport const LoginPage = definePage({});',
    );
    await answer(LOOK);

    const text = await draft(1, '/shop', '/help', '/login', '/item/1', '/item/2');

    expect(text).toContain('tests/pages/shop.page.ts exists already');
    expect(text).toContain('tests/pages/shop.page.ts has a HelpPage already');
    expect(text).toContain('tests/pages/shop.page.ts has a LoginPage already');
    expect(text).toContain('/item/1 and /item/2 would both be called ItemPage.');
    expect(existsSync(join(folder, 'given.txt'))).toBe(false);
});

test('leaves a file with exports that the user wrote alone, although the config has a pattern', async () => {
    await usePattern();
    await writePages('export {};\n');
    await answer(LOOK);

    expect(await draft(1, '/login')).toContain("Use `pages: 'tests/pages/index.ts'` to keep it");
    expect(await readdir(join(folder, 'tests/pages'))).toEqual(['index.ts']);
});

test('lists linked pages, and the command that drafts them where nobody can answer', async () => {
    await usePattern();
    await mkdir(join(folder, 'tests/pages'));
    await writeFile(join(folder, 'tests/pages/home.page.ts'), 'export class HomePage {}');
    const links = [
        { address: '/basket', label: 'Basket' },
        { address: '/logout', label: 'Leave' },
    ];
    await writeFile(join(folder, 'links.json'), JSON.stringify([links]));

    const text = await draft(0, '--links', '/');

    expect(text).toContain('  1. /basket  "Basket"\n');
    expect(text).toContain('pw-booty-strap draft /basket\n');
    expect(text).not.toContain('/logout');
    expect((await readdir(join(folder, 'tests/pages'))).sort()).toEqual([
        'home.page.ts',
        'index.ts',
    ]);
});

test('says when every linked page has a page object, or the first page cannot be seen', async () => {
    await mkdir(join(folder, 'tests/pages'));
    await writeFile(join(folder, 'tests/pages/HomePage.ts'), '');
    await writeFile(join(folder, 'links.json'), '[[]]');
    expect(await draft(0, '--links', '/')).toContain('has a page object already');

    await writeFile(join(folder, 'links.json'), '[{ "status": 500 }]');
    expect(await draft(1, '--links', '/')).toContain('/ answered 500');
});

test('writes a page object in Python, which no file exports', async () => {
    await usePattern();
    await answer(LOOK);

    const text = await draft(0, '/login', '--language', 'python');

    expect(text).not.toContain('Have the tests written');
    expect(text).toContain('Wrote 1 file:');
    expect(text).toContain('1. Edit tests/pages/login_page.py:');
    expect(await readdir(join(folder, 'tests/pages'))).toEqual(['login_page.py']);
    expect(await readFile(join(folder, 'tests/pages/login_page.py'), 'utf8')).toContain(
        'self.sign_in = page.get_by_role("button", name="Sign in", exact=True)',
    );
    expect(await draft(1, '/login', '--language', 'python')).toContain(
        'login_page.py exists already',
    );
});

test('keeps the language in the command for linked pages, and refuses one that it does not know', async () => {
    await writeFile(join(folder, 'links.json'), '[[{ "address": "/basket", "label": "" }]]');

    expect(await draft(0, '--links', '/', '--language', 'python')).toContain(
        'pw-booty-strap draft / /basket --language python\n',
    );
    expect(await draft(2, '/login', '--language', 'ruby')).toContain(
        '--language is one of: typescript, python.',
    );
});

test('puts page objects in Python in the folder that is given, and repeats the flags', async () => {
    await answer(LOOK);
    await writeFile(join(folder, 'links.json'), '[[]]');
    const flags = ['--language', 'python', '--folder', 'e2e/my pages'];

    await draft(0, '/login', ...flags);

    expect(await readdir(join(folder, 'e2e/my pages'))).toEqual(['login_page.py']);
    expect(await draft(0, '--links', '/', ...flags)).toContain(
        'pw-booty-strap draft / --language python --folder ',
    );
});

test('explains flags that do not go together', async () => {
    expect(await draft(2, '/login', '--base-url', 'http://localhost')).toContain(
        '--base-url is for page objects in Python, so add --language python.',
    );
    await rm(join(folder, 'playwright.config.mjs'));
    expect(await draft(2, '/login', '--language', 'python')).toContain('say where your site is');
});

test('writes tests in Python beside the page objects, and says how to run them', async () => {
    await answer(LOOK);
    const flags = ['--language', 'python', '--tests'];

    const text = await draft(0, '/login', ...flags);

    expect(text).toContain('Wrote 2 files:');
    expect(text).toContain('pytest tests/test_login_page.py --base-url <address of your site>');
    expect(await readFile(join(folder, 'tests/test_login_page.py'), 'utf8')).toContain(
        'expect(login_page.sign_in).to_be_visible()',
    );
    await rm(join(folder, 'tests/pages/login_page.py'));
    expect(await draft(1, '/login', ...flags)).toContain('tests/test_login_page.py exists already');
    expect(existsSync(join(folder, 'tests/pages/login_page.py'))).toBe(false);

    expect(await draft(2, '/login', '--tests')).toContain(
        '`pw-booty-strap generate-ui` writes tests',
    );
    expect(await draft(2, '/login', ...flags, '--folder', 'my pages')).toContain(
        'Python cannot import',
    );
});

/** Gives the project a script and the lockfile of a package manager. */
async function useScript(command: string, lockfile: string): Promise<void> {
    const manifest = { type: 'module', scripts: { 'ui:generate': command } };
    await writeFile(join(folder, 'package.json'), JSON.stringify(manifest));
    await writeFile(join(folder, lockfile), '');
}

test('ends with the script of the project that writes the tests', async () => {
    await useScript('pw-booty-strap generate-ui', 'pnpm-lock.yaml');
    await usePattern();
    await answer(LOOK);

    expect(await draft(0, '/login')).toEndWith(
        '  3. Have the tests written:\n       pnpm run ui:generate\n',
    );
});

test.each([
    ['has no such script', undefined, [], ''],
    ['uses that name for something else', 'other-tool', [], ''],
    [
        'was given flags',
        'pw-booty-strap generate-ui',
        ['--config', 'playwright.config.mjs', '--project', 'my shop'],
        ' --config playwright.config.mjs --project "my shop"',
    ],
])('ends with the command itself when the project %s', async (_, script, flags, shown) => {
    if (script === undefined) {
        await writeFile(join(folder, 'pnpm-lock.yaml'), '');
    } else {
        await useScript(script, 'pnpm-lock.yaml');
    }
    await answer(LOOK);

    expect(await draft(0, '/login', ...flags)).toEndWith(
        `Have the tests written:\n       pnpm exec pw-booty-strap generate-ui${shown}\n`,
    );
});

test('says that the tests need the identity too, because the flag is for the draft only', async () => {
    await answer(LOOK);

    const text = await draft(0, '/login', '--identity', 'courier');

    const who = text.indexOf("who opens it in the tests: identity: { ui: 'courier' }");
    expect(who).toBeGreaterThan(-1);
    expect(text.indexOf('Have the tests written:')).toBeGreaterThan(who);
});
