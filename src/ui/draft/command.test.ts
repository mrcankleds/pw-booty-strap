import { afterEach, beforeEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

/** The command as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('command.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ runDraft }) => {
    process.exitCode = await runDraft(process.argv.slice(3), process.argv[2]);
});`;

/** Stands in for `defineConfig`, which would need the built package. */
const configFile = (ui: string): string =>
    `export default Object.defineProperty({}, Symbol.for('pw-booty-strap.ui-settings'), { value: ${ui} });`;

/**
 * Stands in for Playwright: keeps the test file that it is given, and answers from `look.json`, or
 * fails when there is none.
 */
const PLAYWRIGHT = `import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const { file, results } = JSON.parse(process.env.PW_BOOTY_STRAP_PAGES);
copyFileSync(file, 'given.txt');
if (existsSync('look.json')) copyFileSync('look.json', join(results, 'look.json'));
else console.log('SyntaxError: Unexpected token in fixtures.ts');`;

const LOOK = {
    path: '/login',
    areas: [{ role: 'form', parts: [{ role: 'button', name: 'Sign in' }] }],
    leftOut: { repeated: 3, unnamed: 1 },
};

let folder = '';
beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'pw-draft-'));
    const cli = join(folder, 'node_modules/@playwright/test');
    await mkdir(cli, { recursive: true });
    await mkdir(join(folder, 'tests'));
    const files = {
        'package.json': '{ "type": "module" }',
        'playwright.config.mjs': configFile('{}'),
        'node_modules/@playwright/test/package.json':
            '{ "type": "module", "exports": { "./cli": "./cli.js" } }',
        'node_modules/@playwright/test/cli.js': PLAYWRIGHT,
    };
    for (const [name, text] of Object.entries(files)) {
        await writeFile(join(folder, name), text);
    }
});
afterEach(async () => {
    await removeFolder(folder);
});

/** Runs the command under Node, and checks its exit code. */
function draft(code: number, ...argv: readonly string[]): string {
    const { status, stdout, stderr } = spawnSync('node', ['-e', RUNNER, ENTRY, folder, ...argv], {
        encoding: 'utf8',
        cwd: folder,
    });
    expect({ status, output: stdout + stderr }).toMatchObject({ status: code });
    return stdout + stderr;
}

/** Sets what is on the page. */
async function answer(look: object): Promise<void> {
    await writeFile(join(folder, 'look.json'), JSON.stringify(look));
}

/** Writes the file that exports the page objects. */
async function writePages(text: string): Promise<void> {
    await mkdir(join(folder, 'tests/pages'));
    await writeFile(join(folder, 'tests/pages/index.ts'), text);
}

test('writes one file, and says what is left to do', async () => {
    await answer(LOOK);

    const text = draft(0, '/login');

    expect(text).toContain('Wrote 1 file:');
    expect(text).toContain('2. Edit tests/pages/LoginPage.ts:');
    expect(text).toContain(
        'Left out:\n  3 inside lists and tables\n  1 without an accessible name',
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

    const text = draft(0, '/login', '--name', 'SignInPage');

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

    expect(draft(0, '/login')).toContain(
        "module.exports.LoginPage = require('./LoginPage.cjs').LoginPage;",
    );
    expect(existsSync(join(folder, 'tests/pages/LoginPage.cjs'))).toBe(true);
});

test('writes nothing over a file or a name that is there, without opening the page', async () => {
    await writePages("export { LoginPage } from './login.js';\n");
    await writeFile(join(folder, 'tests/pages/HelpPage.ts'), 'mine');
    await answer(LOOK);

    expect(draft(1, '/login')).toContain('tests/pages/index.ts has a LoginPage already');
    expect(draft(1, '/help')).toContain('tests/pages/HelpPage.ts exists already');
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

    draft(0, "/it's", '--identity', 'courier', '--name', 'ItPage');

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

    expect(draft(1, '/account')).toContain(message);
    expect(existsSync(join(folder, 'tests/pages'))).toBe(false);
});

test('shows what Playwright says when the test cannot start, and tidies up', async () => {
    expect(draft(1, '/login')).toContain('Unexpected token in fixtures.ts');
    expect(await readdir(join(folder, 'tests'))).toEqual([]);
});

test('explains wrong arguments, and shows its help', () => {
    expect(draft(0, '--help')).toContain('Usage: pw-booty-strap draft <address>');
    expect(draft(2)).toContain('Give one address');
    expect(draft(2, '/a', '/b')).toContain('Give one address');
    expect(draft(2, '/a', '--nam', 'X')).toContain('Did you mean --name?');
    expect(draft(2, '/17')).toContain('Name the page object with --name.');
    expect(draft(2, '/a', '--name', '../Evil')).toContain('Name the page object with --name.');
    expect(draft(2, 'C:/Program Files/Git/login')).toContain('leave out the first /');
    expect(draft(2, 'http://[')).toContain('That is not an address.');
    expect(draft(2, 'file:///etc/passwd')).toContain('must start with http:// or https://');
    const secret = draft(2, 'https://sam:hunter2@example.com/');
    expect(secret).toContain('Leave the user name and password out');
    expect(secret).not.toContain('hunter2');
});
