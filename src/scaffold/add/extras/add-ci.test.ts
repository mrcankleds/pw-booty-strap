import { beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { EXISTING, useExistingProject } from '../../../lib/testing/existing-project.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';

// Each test starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const PROJECT = useExistingProject();
const { run, snapshot } = PROJECT;
const WORKFLOW = path.join('.github', 'workflows', 'e2e.yml');

/** Writes files into the project, with the folders they need. */
async function write(files: Readonly<Record<string, string>>): Promise<void> {
    for (const [name, content] of Object.entries(files)) {
        const file = path.join(PROJECT.dir, name);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, content);
    }
}

/** Writes the config of the project. */
const configure = async (settings: string): Promise<void> => {
    await write({ 'playwright.config.js': `module.exports = { ${settings} };\n` });
};

/** Reads the workflow of the project. */
const workflow = async (): Promise<string> =>
    await readFile(path.join(PROJECT.dir, WORKFLOW), 'utf8');

beforeEach(async () => {
    await mkdir(path.join(PROJECT.dir, '.git'));
});

describe('add ci', () => {
    test('writes the workflow and changes nothing else', async () => {
        await write({ 'package-lock.json': '{}' });
        const { stdout, code } = await run('add', 'ci');
        expect(code).toBe(0);
        const { [WORKFLOW]: text, ...others } = await snapshot();
        expect(others).toEqual({ ...EXISTING, 'package-lock.json': '{}' });
        expect(text).toContain('npm ci');
        expect(text).toContain('npx playwright install --with-deps chromium\n');
        // The config has no HTML report.
        expect(text).not.toContain('upload-artifact');
        expect(stdout).toContain('It installs chromium');
        expect(stdout).not.toMatch(/Then run|There is no|no Git repository|\.gitignore/u);
    });

    test('installs the browsers of the config, each once', async () => {
        await configure(`
            use: { browserName: 'firefox' },
            projects: [
                { name: 'a' },
                { name: 'b', use: { browserName: 'firefox' } },
                { name: 'c', use: { defaultBrowserType: 'webkit', browserName: undefined } },
                { name: 'd', use: { browserName: 'chromium', channel: 'msedge' } },
            ]`);
        await run('add', 'ci');
        expect(await workflow()).toContain('--with-deps firefox webkit msedge\n');
    });

    test('keeps the HTML report of a project without tokens, wherever it is', async () => {
        await configure("reporter: [['list'], ['html', { outputFolder: 'out/html' }]]");
        await run('add', 'ci');
        expect(await workflow()).toContain('path: out/html/\n');
    });

    test('leaves the report out when it can store tokens', async () => {
        await configure("testDir: './tests', reporter: 'html'");
        await write({ 'tests/auth/identities.ts': 'export {};\n' });
        const { stdout } = await run('add', 'ci');
        expect(await workflow()).not.toContain('upload-artifact');
        expect(stdout).toContain('It does not keep the HTML report');
    });

    test('installs every browser when the config does not load', async () => {
        await write({ 'playwright.config.js': "require('not-installed');\n" });
        const { stdout } = await run('add', 'ci', '-p', 'npm');
        expect(await workflow()).toContain('npx playwright install --with-deps\n');
        expect(stdout).toContain('could not be read');
    });

    test('uses the version of pnpm that package.json names, or says which one it chose', async () => {
        await write({ 'pnpm-lock.yaml': '' });
        const { stdout } = await run('add', 'ci', '--dry-run');
        expect(stdout).toMatch(/It installs pnpm \d+\./u);
        await write({ 'package.json': '{ "packageManager": "pnpm@11.2.0" }' });
        await run('add', 'ci');
        expect(await workflow()).toMatch(/pnpm\/action-setup@.*\n\s+- uses: actions\/setup-node/u);
    });

    test('says what is missing: a lockfile and a repository', async () => {
        await removeFolder(path.join(PROJECT.dir, '.git'));
        const { stdout } = await run('add', 'ci', '-p', 'yarn');
        expect(stdout).toContain('There is no yarn.lock yet');
        expect(stdout).toContain('in no Git repository yet');
    });

    test('leaves a workflow for Playwright alone, and adds no second one', async () => {
        const own = path.join('.github', 'workflows', 'tests.yaml');
        await write({ [own]: 'run: npx playwright test\n' });
        const { stdout, code } = await run('add', 'ci');
        expect(code).toBe(0);
        expect(stdout).toContain('.github/workflows/tests.yaml, so no other is added');
        expect(Object.keys(await snapshot())).not.toContain(WORKFLOW);
    });

    test('never replaces a file of the same name', async () => {
        await write({ [WORKFLOW]: 'name: Something else\n' });
        const { stderr, code } = await run('add', 'ci');
        expect(code).toBe(2);
        expect(stderr).toContain('.github/workflows/e2e.yml');
        expect(await workflow()).toBe('name: Something else\n');
    });

    test('knows the config of a layer that is added with it', async () => {
        await rm(path.join(PROJECT.dir, 'playwright.config.js'));
        const alone = await run('add', 'ci');
        expect(alone.code).toBe(2);
        expect(alone.stderr).toContain('There is no Playwright config');
        await run('add', 'api', 'ci', '-p', 'npm');
        const text = await workflow();
        expect(text).toContain('npx pw-booty-strap generate-api --offline');
        expect(text).not.toContain('upload-artifact');
    });

    describe('in a monorepo', () => {
        beforeEach(async () => {
            await write({
                'yarn.lock': '',
                'package.json': '{ "packageManager": "yarn@4.9.0", "workspaces": ["packages/*"] }',
                'packages/e2e/package.json': '{ "name": "e2e" }',
                'packages/e2e/playwright.config.js': 'module.exports = {};\n',
                // For the tests of another folder.
                '.github/workflows/web.yml': 'run: npx playwright test\n',
            });
        });

        test('writes to the root, and installs there', async () => {
            const { stdout } = await run('add', 'ci', 'packages/e2e');
            expect(stdout).toContain('../../.github/workflows/e2e-e2e.yml');
            const file = path.join(PROJECT.dir, '.github', 'workflows', 'e2e-e2e.yml');
            const text = await readFile(file, 'utf8');
            expect(text).toContain('working-directory: packages/e2e\n');
            expect(text).toContain('run: yarn install --immutable\n        working-directory: .\n');
            expect(text).toContain('run: corepack enable');
        });

        test('asks for no change of a package.json above the project', async () => {
            await write({ 'apps/shop/playwright.config.js': 'module.exports = {};\n' });
            const { stdout, code } = await run('add', 'ci', 'apps/shop');
            expect(code).toBe(0);
            expect(stdout).toContain('e2e-shop.yml');
            expect(stdout).not.toContain('Make the changes to package.json');
        });

        test('finds the workflow of the same folder', async () => {
            await run('add', 'ci', 'packages/e2e');
            const { stdout } = await run('add', 'ci', 'packages/e2e');
            expect(stdout).toContain('e2e-e2e.yml, so no other is added');
        });

        test('a root package.json that is no JSON does not stop it', async () => {
            await write({ 'package.json': '{' });
            const { code } = await run('add', 'ci', 'packages/e2e');
            expect(code).toBe(0);
        });
    });
});
