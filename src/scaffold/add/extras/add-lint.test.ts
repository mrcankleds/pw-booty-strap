import { beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { EXISTING, useExistingProject } from '../../../lib/testing/existing-project.ts';

// Each test starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const PROJECT = useExistingProject();
const { run, snapshot } = PROJECT;
const CONFIG = 'eslint.config.mjs';

/** Writes files into the project. */
const write = async (files: Readonly<Record<string, string>>): Promise<void> => {
    for (const [file, text] of Object.entries(files)) {
        await mkdir(path.dirname(path.join(PROJECT.dir, file)), { recursive: true });
        await writeFile(path.join(PROJECT.dir, file), text);
    }
};

/** A `package.json` with these development dependencies and scripts. */
const manifest = (devDependencies: object, scripts: object = {}): Record<string, string> => ({
    'package.json': JSON.stringify({ scripts, devDependencies }),
});

// Stops the search for a linter in the project, whatever is above the temporary folder.
beforeEach(async () => {
    await mkdir(path.join(PROJECT.dir, '.git'));
});

describe('add lint', () => {
    test('writes one file, and prints the packages and the script', async () => {
        const { stdout, code } = await run('add', 'lint', '-p', 'npm');
        expect(code).toBe(0);
        const { [CONFIG]: config, ...others } = await snapshot();
        expect(others).toEqual({ ...EXISTING });
        expect(config).toContain("files: ['tests/**/*.{js,mjs,cjs,ts}']");
        expect(stdout).toContain('Added 1 file to');
        expect(stdout).toContain('"lint": "eslint tests",');
        expect(stdout).toMatch(
            /npm install .*"eslint@.*"eslint-plugin-playwright@.*"typescript-eslint@.*"typescript@\^6/u,
        );
        expect(stdout).toContain('npm run lint');
        // Nothing of the layers.
        for (const other of [
            'pw-booty-strap@',
            'playwright install',
            '.gitignore',
            'typescript7',
        ]) {
            expect(stdout).not.toContain(other);
        }
    });

    test.each([
        ['playwright.config.js', false],
        ['playwright.config.ts', true],
    ])('with %s and a tsconfig.json, reads types: %p', async (name, isTyped) => {
        await write({ [name]: "export default { testDir: './e2e' };\n", 'tsconfig.json': '{}' });
        await run('add', 'lint');
        const text = (await snapshot())[CONFIG] ?? '';
        expect(text.includes('projectService: true')).toBe(isTyped);
        expect(text.includes('no-floating-promises')).toBe(isTyped);
        expect(text.includes('includePageLocatorMethods')).toBe(!isTyped);
    });

    test('checks everything when the tests are the whole project', async () => {
        await write({ 'playwright.config.js': "module.exports = { testDir: '.' };\n" });
        const { stdout } = await run('add', 'lint');
        expect((await snapshot())[CONFIG]).toContain("files: ['**/*.{js,mjs,cjs,ts}']");
        expect(stdout).toContain('"lint": "eslint .",');
    });

    test.each(['^7.1.2', '7.0.0', 'latest'])(
        'keeps TypeScript %s beside version 6',
        async (range) => {
            await write(manifest({ typescript: range }));
            const before = await snapshot();
            const refused = await run('add', 'lint', '--install');
            expect(refused.code).toBe(2);
            expect(refused.stderr).toContain(`typescript ${range} (needs ^6.0.3)`);
            expect(await snapshot()).toEqual(before);

            const { stdout } = await run('add', 'lint', '-p', 'pnpm');
            const kept = range === 'latest' ? '^7.1.2' : range;
            expect(stdout).toMatch(/pnpm add .*typescript@\^6\.0\.3/u);
            expect(stdout).toContain(`typescript7@npm:typescript@${kept}`);
            expect(stdout).toContain(
                '"typecheck": "node node_modules/typescript7/bin/tsc --noEmit"',
            );
            expect((await snapshot())['package.json']).toBe(before['package.json'] ?? '');
        },
    );

    test('leaves versions alone that work', async () => {
        await write(manifest({ typescript: '^5.9.0', eslint: '^9.39.0' }));
        const { stdout } = await run('add', 'lint');
        expect(stdout).not.toContain('typescript@');
        expect(stdout).not.toContain('"eslint@');
        expect(stdout).not.toContain('older or different');
    });

    test('names an ESLint that is too old', async () => {
        await write(manifest({ eslint: '^8.57.0' }));
        expect((await run('add', 'lint')).stdout).toContain('eslint ^8.57.0 (needs ^10');
    });

    test('gives the script another name when lint is taken', async () => {
        await write(manifest({}, { lint: 'next lint' }));
        const { stdout } = await run('add', 'lint', '-p', 'npm');
        expect(stdout).toContain('"lint:tests": "eslint tests",');
        expect(stdout).toContain('npm run lint:tests');
    });

    test('enters a project whose package.json is above it', async () => {
        await write({ 'apps/shop-e2e/project.json': '{}' });
        const { stdout } = await run('add', 'lint', 'apps/shop-e2e');
        expect(stdout).toContain('"lint": "cd apps/shop-e2e && eslint tests",');
        expect(Object.keys(await snapshot())).toContain(path.join('apps', 'shop-e2e', CONFIG));
    });

    test('goes together with a layer, whose files it leaves as they are', async () => {
        const { stdout, code } = await run('add', 'lint', 'pom', '-p', 'npm');
        expect(code).toBe(0);
        const files = Object.keys(await snapshot());
        expect(files).toContain(CONFIG);
        expect(files).toContain(path.join('tests', 'pages', 'index.ts'));
        expect(stdout.split('npm install --save-dev')).toHaveLength(2);
        expect(stdout.split('Add to "scripts"')).toHaveLength(2);
    });

    test('is offered when it is mistyped', async () => {
        expect((await run('add', 'lnt')).stderr).toContain('Did you mean lint?');
    });
});

describe('add lint, with a linter', () => {
    test('prints what to add to an ESLint config', async () => {
        await write({ 'eslint.config.js': 'export default [];\n' });
        const before = await snapshot();
        const { stdout, code } = await run('add', 'lint', '-p', 'npm');
        expect(code).toBe(0);
        expect(await snapshot()).toEqual(before);
        expect(stdout).toContain('No files were added.');
        expect(stdout).toContain("import playwright from 'eslint-plugin-playwright';");
        expect(stdout).toContain("files: ['tests/**'],");
        expect(stdout).toMatch(
            /npm install --save-dev --save-exact "eslint-plugin-playwright@\S+"$/mu,
        );
        expect(stdout).not.toContain('"scripts"');
    });

    test('uses require for a config that does', async () => {
        await write({ 'eslint.config.js': 'module.exports = [];\n' });
        expect((await run('add', 'lint')).stdout).toContain(
            "const playwright = require('eslint-plugin-playwright');",
        );
    });

    test('names the paths from a config above the project', async () => {
        await write({ 'eslint.config.js': '', 'packages/e2e/package.json': '{}' });
        const { stdout } = await run('add', 'lint', 'packages/e2e');
        expect(stdout).toContain('You have an ESLint config, ../../eslint.config.js');
        expect(stdout).toContain("files: ['packages/e2e/tests/**'],");
        expect(stdout).toContain('in the folder of that config');
        expect(stdout).not.toContain('--save-dev');
    });

    test('has nothing to add to a config with the Playwright rules', async () => {
        await write({ 'eslint.config.js': "import 'eslint-plugin-playwright';\n" });
        const { stdout } = await run('add', 'lint');
        expect(stdout).toContain('eslint.config.js has the Playwright rules already.');
        expect(stdout).not.toContain('Then run');
    });

    test.each([
        ['.eslintrc.json', '{}', 'migration-guide'],
        ['package.json', '{ "eslintConfig": {} }', 'migration-guide'],
        ['biome.json', '{}', 'noPlaywrightMissingAwait'],
        ['.oxlintrc.json', '{}', 'typescript/no-floating-promises'],
    ])('writes nothing beside %s, and says what to do', async (name, text, advice) => {
        await write({ [name]: text });
        const before = await snapshot();
        const { stdout, code } = await run('add', 'lint');
        expect(code).toBe(0);
        expect(await snapshot()).toEqual(before);
        expect(stdout).toContain(`set up in ${name}`);
        expect(stdout).toContain(advice);
        expect((await run('add', 'lint', '--dry-run')).stdout).toContain(advice);
    });

    test.each([
        ['.prettierrc', '{}'],
        ['biome.json', '{ "linter": { "enabled": false } }'],
    ])('adds ESLint beside a formatter, %s, and leaves that alone', async (name, text) => {
        await write({ [name]: text });
        await run('add', 'lint');
        const files = await snapshot();
        expect(files[name]).toBe(text);
        expect(files).toHaveProperty([CONFIG]);
    });
});
