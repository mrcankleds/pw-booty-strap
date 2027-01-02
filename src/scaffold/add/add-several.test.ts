import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { EXISTING, useExistingProject } from '../../lib/testing/existing-project.ts';
import { resolveOptions } from '../options.ts';
import { OPTIONAL_LAYERS, renderLayers, renderProject } from '../templates.ts';

// Each test starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const PROJECT = useExistingProject();
const { run, snapshot } = PROJECT;

/** The scripts that the printed steps run, in order. */
const scriptsRun = (stdout: string): readonly string[] =>
    [...stdout.matchAll(/^ {2}npm run (\S+)$/gmu)].map(([, name = '']) => name);

describe('add with several layers', () => {
    test('write what a new project gets, in any order', async () => {
        const { stdout, code } = await run('add', 'auth', 'pom', 'api', '-p', 'npm');
        expect(code).toBe(0);
        const options = resolveOptions({
            targetDir: PROJECT.dir,
            packageManager: 'npm',
            pom: true,
            api: true,
            auth: true,
        });
        const added = [
            '.env.example',
            'env.ts',
            ...(await renderLayers(options, OPTIONAL_LAYERS)).map((file) => file.path),
        ];
        const starter = await renderProject(options);
        const expected = starter.filter((file) => added.includes(file.path));
        expect(expected).toHaveLength(added.length);
        expect(await snapshot()).toEqual({
            ...EXISTING,
            ...Object.fromEntries(
                expected.map((file) => [path.normalize(file.path), file.content]),
            ),
        });
        expect(stdout).toContain(`Added ${String(added.length)} files`);
    });

    test('need one install command, one edit of each file and both scripts', async () => {
        const { stdout } = await run('add', 'pom', 'api', 'auth', '-p', 'npm');
        for (const once of [
            'npm install --save-dev',
            'In your Playwright config, keep your own settings',
            'browsers: ENV.BROWSERS',
            'Add to .gitignore',
            'Add to "scripts"',
            // A second `use` in a config would replace the first.
            "trace: 'off'",
            "reporter: 'list'",
        ]) {
            expect(stdout.split(once)).toHaveLength(2);
        }
        expect(stdout).toMatch(/npm install .*@axe-core\/playwright@.*zod@/u);
        expect(stdout).toContain('"generate": "pw-booty-strap generate",');
        expect(scriptsRun(stdout)).toEqual(['generate']);
    });

    test('leave a `generate` script of another tool alone', async () => {
        await writeFile(
            path.join(PROJECT.dir, 'package.json'),
            JSON.stringify({ scripts: { generate: 'prisma generate' } }),
        );
        const { stdout } = await run('add', 'pom', 'api', '-p', 'npm');
        expect(stdout).not.toContain('"generate":');
        expect(scriptsRun(stdout)).toEqual(['api:generate', 'ui:generate']);
    });

    test.each([
        ['other-tool', 'npx pw-booty-strap generate-ui'],
        ['pw-booty-strap generate-ui --project firefox', 'npm run ui:generate'],
    ])('run a `ui:generate` script only if it is ours: %s', async (script, command) => {
        await writeFile(
            path.join(PROJECT.dir, 'package.json'),
            JSON.stringify({ scripts: { 'ui:generate': script } }),
        );
        const { stdout } = await run('add', 'pom', '-p', 'npm');
        expect(stdout).toContain(`\n  ${command}\n`);
        expect(stdout).not.toContain('"ui:generate":');
        expect(scriptsRun(stdout)).toEqual(command.startsWith('npm run') ? ['ui:generate'] : []);
    });

    test('name the identities inside the settings of the APIs', async () => {
        await writeFile(
            path.join(PROJECT.dir, 'playwright.config.js'),
            "module.exports = { testDir: './e2e' };\n",
        );
        const line = "    identities: 'e2e/auth/identities.ts',";
        const { stdout } = await run('add', 'api', 'auth');
        expect(stdout.split(line)).toHaveLength(2);
        expect(stdout).not.toContain('If your Playwright config lists APIs');
    });

    test('are all left out when one is there already', async () => {
        await run('add', 'api');
        const before = await snapshot();
        const { stderr, code } = await run('add', 'pom', 'api');
        expect(code).toBe(2);
        expect(stderr).toContain('docs/api-schema/example.yaml');
        expect(stderr).toContain('leave it out');
        expect(await snapshot()).toEqual(before);
    });

    test.each([
        [['pom', './api'], 'api', false],
        [['pom', 'e2e', 'api'], 'e2e', true],
    ])('can be followed by a folder: %p', async (words, folder, hasApi) => {
        await mkdir(path.join(PROJECT.dir, folder));
        await writeFile(path.join(PROJECT.dir, folder, 'package.json'), '{}');
        expect((await run('add', ...words)).code).toBe(0);
        const added = Object.keys(await snapshot());
        expect(added).toContain(path.join(folder, 'tests', 'pages', 'index.ts'));
        expect(added.includes(path.join(folder, 'docs/api-schema/README.md'))).toBe(hasApi);
        expect(await readdir(PROJECT.dir)).not.toContain('tests');
    });
});
