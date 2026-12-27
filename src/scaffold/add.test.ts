import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    OPTIONAL_LAYERS,
    renderConfig,
    renderProject,
    renderLayers,
    type TOptionalLayer,
} from './templates.ts';
import { resolveOptions } from './options.ts';
import { API_SETTINGS_KEY } from '../lib/api-settings-key.ts';
import { shellQuote } from '../lib/shell-quote.ts';
import { UI_SETTINGS_KEY } from '../lib/ui-files.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

// Each test starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const REPO = path.join(import.meta.dir, '..', '..');
const CLI = path.join(REPO, 'src', 'cli.ts');

/** A CommonJS project that already uses Playwright: no "type" in its package.json. */
const EXISTING: Readonly<Record<string, string>> = {
    'package.json': '{ "name": "shop", "devDependencies": { "@playwright/test": "^1.70.0" } }\n',
    'playwright.config.js': "module.exports = { testDir: './tests' };\n",
    '.gitignore': 'node_modules/\n',
};

let dir = '';
beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'pb add '));
    for (const [file, content] of Object.entries(EXISTING)) {
        await writeFile(path.join(dir, file), content);
    }
});
afterEach(async () => {
    await removeFolder(dir);
});

const run = async (...args: string[]) => {
    const proc = Bun.spawn(['bun', CLI, ...args], { cwd: dir, stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
    ]);
    return { stdout, stderr, code };
};

/** Every file in the project with its contents. */
const snapshot = async (): Promise<Record<string, string>> => {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile());
    return Object.fromEntries(
        await Promise.all(
            files.map(async (entry) => {
                const file = path.join(entry.parentPath, entry.name);
                return [path.relative(dir, file), await readFile(file, 'utf8')] as const;
            }),
        ),
    );
};

/** What a layer writes into {@link EXISTING}. */
const layerFiles = async (layer: TOptionalLayer) =>
    renderLayers(resolveOptions({ targetDir: dir, [layer]: true }), [layer]);

describe.each([...OPTIONAL_LAYERS])('add %s', (layer) => {
    test('writes only the files of the layer and changes nothing', async () => {
        const { stdout, code } = await run('add', layer, '-p', 'npm');
        expect(code).toBe(0);
        const added = await layerFiles(layer);
        expect(await snapshot()).toEqual({
            ...EXISTING,
            ...Object.fromEntries(added.map((file) => [path.normalize(file.path), file.content])),
        });
        for (const file of added) {
            expect(stdout).toContain(file.path);
            expect(file.content).not.toMatch(/from '\.[^']*\.ts'/u);
        }
        expect(stdout).toContain('npm install --save-dev --save-exact');
        expect(stdout).not.toContain('@playwright/test@');
    });

    test('a second run conflicts and writes nothing', async () => {
        expect((await run('add', layer)).code).toBe(0);
        const before = await snapshot();
        const { stderr, code } = await run('add', layer);
        expect(code).toBe(2);
        expect(stderr).toContain('Move or rename these files first');
        expect(await snapshot()).toEqual(before);
    });

    test('one existing file stops the whole addition', async () => {
        const last = (await layerFiles(layer)).at(-1)?.path ?? '';
        await mkdir(path.dirname(path.join(dir, last)), { recursive: true });
        await writeFile(path.join(dir, last), 'mine');
        const before = await snapshot();
        const { stderr, code } = await run('add', layer);
        expect(code).toBe(2);
        expect(stderr).toContain(last);
        expect(await snapshot()).toEqual(before);
    });

    test('--dry-run lists the files and writes nothing', async () => {
        const { stdout, code } = await run('add', layer, '--dry-run');
        expect(code).toBe(0);
        expect(stdout.trim().split('\n')).toEqual((await layerFiles(layer)).map((f) => f.path));
        expect(await snapshot()).toEqual({ ...EXISTING });
    });
});

describe('add', () => {
    test('api says what to add to the existing files', async () => {
        const { stdout } = await run('add', 'api', '-p', 'pnpm');
        expect(stdout).toContain('"api:generate": "pw-booty-strap generate-api",');
        expect(stdout).toContain('playwright/.auth/');
        expect(stdout).toContain("trace: 'off'");
        expect(stdout).toContain("      schema: 'docs/api-schema/example.yaml',");
        expect(stdout).toMatch(/pnpm add --save-dev --save-exact .*@hey-api\/openapi-ts@/u);
        expect(stdout).toContain('pnpm run api:generate');
        expect(stdout).not.toContain('typescript@');
    });

    test('pom says how to generate tests and to run accessibility tests once', async () => {
        const { stdout } = await run('add', 'pom', '-p', 'npm');
        expect(stdout).toContain('"ui:generate": "pw-booty-strap generate-ui",');
        expect(stdout).toContain("    pages: 'tests/pages/index.ts',");
        expect(stdout).toContain('      grep: withTag(TAGS.check.accessibility),');
        expect(stdout).toContain('      grep: withTag(TAGS.check.performance),');
        expect(stdout).toContain('And to its `use`:\n    // What Lighthouse checks');
        expect(stdout).toContain('"@axe-core/playwright@^4.14.1"');
        expect(stdout).toContain('"lighthouse@^13.9.1"');
        expect(stdout).toContain('npm run ui:generate');
    });

    test.each([
        ['api', ['api', 'chromium']],
        ['pom', ['accessibility', 'lighthouse', 'chromium']],
        ['pom api auth', ['api', 'accessibility', 'lighthouse', 'chromium']],
    ] as const)('%s prints a config that loads as it is', async (layers, projects) => {
        const { stdout } = await run('add', ...layers.split(' '));
        const lines = stdout.split('\n');
        const between = (start: string, end: string): readonly string[] => {
            const from = lines.findIndex((line) => line.startsWith(start));
            return lines.slice(from, lines.indexOf(end, from) + 1);
        };
        const settings = between('Then add to its settings:', '').slice(1);
        const config = path.join(dir, 'printed.config.ts');
        await symlink(path.join(REPO, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
        await writeFile(
            config,
            [
                ...lines.filter((line) => line.startsWith('  import ')),
                'export default defineConfig({',
                ...settings,
                ...between('  projects: [', '  ],'),
                '});',
            ]
                .join('\n')
                // The unit tests run without a build of this package.
                .replace("'pw-booty-strap'", JSON.stringify(path.join(REPO, 'src/index.ts'))),
        );
        const loaded = (await import(config)) as {
            default: { projects: readonly { name: string }[] };
        };
        expect(loaded.default.projects.map(({ name }) => name)).toEqual([...projects]);
        if (layers.includes('api')) {
            expect(Reflect.get(loaded.default, API_SETTINGS_KEY)).toBeDefined();
        }
        if (layers.includes('pom')) {
            expect(Reflect.get(loaded.default, UI_SETTINGS_KEY)).toBeDefined();
        }
        expect(stdout).toContain('If your projects choose tests by tag already');
    });

    describe('several layers at once', () => {
        test('write what a new project gets, in any order', async () => {
            const { stdout, code } = await run('add', 'auth', 'pom', 'api', '-p', 'npm');
            expect(code).toBe(0);
            const layers = await Promise.all(OPTIONAL_LAYERS.map(layerFiles));
            const added = layers.flat().map((file) => file.path);
            const starter = await renderProject(
                resolveOptions({ targetDir: dir, pom: true, api: true, auth: true }),
            );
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
                'In your Playwright config, use these imports',
                'projects: [',
                'Add to .gitignore',
                'Add to "scripts"',
                // A second `use` in a config would replace the first.
                "trace: 'off'",
                "reporter: 'list'",
            ]) {
                expect(stdout.split(once)).toHaveLength(2);
            }
            expect(stdout).not.toContain('use: { trace');
            expect(stdout).toMatch(/npm install .*@axe-core\/playwright@.*zod@/u);
            expect(stdout).toContain('  npm run api:generate\n  npm run ui:generate');
        });

        test('name the identities inside the settings of the APIs', async () => {
            await writeFile(
                path.join(dir, 'playwright.config.js'),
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
            await mkdir(path.join(dir, folder));
            await writeFile(path.join(dir, folder, 'package.json'), '{}');
            expect((await run('add', ...words)).code).toBe(0);
            const added = Object.keys(await snapshot());
            expect(added).toContain(path.join(folder, 'tests', 'pages', 'index.ts'));
            expect(added.includes(path.join(folder, 'docs/api-schema/README.md'))).toBe(hasApi);
            expect(await readdir(dir)).not.toContain('tests');
        });
    });

    test('auth asks for no change of defineConfig', async () => {
        expect((await run('add', 'auth')).stdout).not.toContain('defineConfig');
    });

    describe('without a Playwright config', () => {
        beforeEach(async () => {
            await rm(path.join(dir, 'playwright.config.js'));
        });

        test.each([...OPTIONAL_LAYERS, 'pom api auth'])(
            '%s creates one, the same as a new project',
            async (layers) => {
                const names = layers.split(' ');
                const { stdout, code } = await run('add', ...names, '-p', 'npm');
                expect(code).toBe(0);
                const config = await renderConfig(
                    resolveOptions({
                        targetDir: dir,
                        ...Object.fromEntries(names.map((layer) => [layer, true])),
                    }),
                );
                const files = await snapshot();
                expect(config.map((file) => file.path)).toEqual(
                    layers === 'auth'
                        ? ['playwright.config.ts']
                        : ['playwright.config.ts', 'tests/tags.ts'],
                );
                for (const file of config) {
                    expect(files[path.normalize(file.path)]).toBe(file.content);
                }
                expect(files['package.json']).toBe(EXISTING['package.json'] ?? '');
                expect(stdout).toContain('playwright.config.ts is new');
                expect(stdout).toContain('change its testDir');
                expect(stdout).not.toContain('In your Playwright config');
            },
        );

        test('the next layer keeps that config and says what to change in it', async () => {
            await run('add', 'pom');
            const config = (await snapshot())['playwright.config.ts'] ?? '';
            const { stdout, code } = await run('add', 'api');
            expect(code).toBe(0);
            expect((await snapshot())['playwright.config.ts']).toBe(config);
            expect(stdout).toContain('In your Playwright config');
        });

        test.each([
            'playwright test -c e2e/ci.config.ts',
            'npx playwright test --config=e2e/ci.ts',
        ])('creates none when a script names one: %s', async (command) => {
            await writeFile(
                path.join(dir, 'package.json'),
                JSON.stringify({ scripts: { e2e: command } }),
            );
            const { stdout } = await run('add', 'pom');
            expect(Object.keys(await snapshot())).not.toContain('playwright.config.ts');
            expect(stdout).toContain('In your Playwright config');
        });

        test('a tests/tags.ts of your own stops it, and nothing is written', async () => {
            await mkdir(path.join(dir, 'tests'));
            await writeFile(path.join(dir, 'tests', 'tags.ts'), 'mine');
            const before = await snapshot();
            const { stderr, code } = await run('add', 'pom');
            expect(code).toBe(2);
            expect(stderr).toContain('tests/tags.ts');
            expect(await snapshot()).toEqual(before);
        });
    });

    describe('with tests in another folder', () => {
        const useConfig = async (content: string, file = 'playwright.config.ts'): Promise<void> => {
            await rm(path.join(dir, 'playwright.config.js'));
            await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
            await writeFile(path.join(dir, file), content);
        };
        const addedTo = async (layer: TOptionalLayer): Promise<readonly string[]> =>
            (await run('add', layer, '--dry-run')).stdout.trim().split('\n');

        test('pom goes to the testDir, and the settings name it', async () => {
            await useConfig("export default { testDir: './e2e' };");
            const { stdout, code } = await run('add', 'pom');
            expect(code).toBe(0);
            const files = await snapshot();
            expect(Object.keys(files)).toContain(path.normalize('e2e/pages/index.ts'));
            expect(files[path.normalize('e2e/example-pom.spec.ts')]).toContain('from e2e/pages.');
            expect(await readdir(dir)).not.toContain('tests');
            expect(stdout).toContain("    pages: 'e2e/pages/index.ts',");
            expect(stdout).toContain('The new specs are in e2e/');
            expect(stdout).not.toContain('tests/');
        });

        test('api names the folder of the clients', async () => {
            await useConfig("export default { testDir: './e2e' };");
            const { stdout } = await run('add', 'api');
            expect(stdout).toContain("    output: 'e2e/api',");
            expect(stdout).not.toContain('identities:');
            const guide = (await snapshot())[path.normalize('docs/api-schema/README.md')];
            expect(guide).toContain('wrappers to `e2e/api/`');
        });

        test.each([
            ['auth', 'api'],
            ['api', 'auth'],
        ] as const)('%s and then %s names the identities', async (first, second) => {
            await useConfig("export default { testDir: './e2e' };");
            await run('add', first);
            expect((await run('add', second)).stdout).toContain(
                "    identities: 'e2e/auth/identities.ts',",
            );
        });

        test.each([
            ['the folder of a project', "{ projects: [{ testDir: './e2e/ui' }] }", 'e2e/ui'],
            ['its own location', '{ testDir: import.meta.dirname + "/e2e" }', 'e2e'],
            ['no folder', '{}', 'tests'],
            ['the whole project', "{ testDir: '.' }", 'tests'],
            ['the source of the app', "{ testDir: './src' }", 'src/tests'],
        ])('a config with %s', async (_name, config, folder) => {
            await useConfig(`export default ${config};`);
            expect(await addedTo('pom')).toContain(`${folder}/pages/index.ts`);
        });

        test('a config whose packages are not installed is read as text', async () => {
            await useConfig(
                "import 'not-installed';\nexport default {\n  // testDir: './old',\n  testDir: './e2e',\n};",
            );
            expect(await addedTo('pom')).toContain('e2e/pages/index.ts');
        });

        test.each([
            ["import 'not-installed';\nexport default { testDir: folder };", 'could not be read'],
            ["export default { testDir: '../other' };", 'is outside this project'],
        ])('says why it uses tests/: %s', async (config, reason) => {
            await useConfig(config);
            const { stdout, code } = await run('add', 'pom');
            expect(code).toBe(0);
            expect(await readdir(dir)).toContain('tests');
            expect(stdout).toContain(reason);
            expect(stdout).toContain('only runs the new specs if your testDir includes tests/');
        });

        test('a config that a script names decides, and the new script uses it', async () => {
            await useConfig("export default { testDir: './specs' };", 'e2e/ci.config.ts');
            await writeFile(
                path.join(dir, 'package.json'),
                JSON.stringify({ scripts: { e2e: 'playwright test --config=e2e/ci.config.ts' } }),
            );
            const { stdout } = await run('add', 'pom');
            expect(stdout).toContain('  e2e/specs/pages/index.ts');
            expect(stdout).toContain('generate-ui --config e2e/ci.config.ts",');
        });
    });

    test('leaves out what the project already has', async () => {
        await writeFile(
            path.join(dir, 'package.json'),
            '{ "scripts": { "api:generate": "x" }, "dependencies": { "zod": "4.9.0" } }',
        );
        await writeFile(path.join(dir, '.gitignore'), 'playwright/.auth/\n');
        const { stdout } = await run('add', 'api');
        expect(stdout).not.toContain('package.json:');
        expect(stdout).not.toContain('.gitignore');
        expect(stdout).not.toContain('zod@');
    });

    test.each(['/playwright/.auth/', 'playwright/.auth', '/playwright/'])(
        'sees that .gitignore covers saved logins with "%s"',
        async (line) => {
            await writeFile(path.join(dir, '.gitignore'), `node_modules/\n${line}\n`);
            expect((await run('add', 'auth')).stdout).not.toContain('.gitignore');
        },
    );

    test('updates listed packages that are older than this package supports, and says so', async () => {
        await writeFile(
            path.join(dir, 'package.json'),
            '{ "devDependencies": { "@playwright/test": "^1.50.0", "@hey-api/openapi-ts": "0.60.0", "zod": "3" } }',
        );
        const { stdout } = await run('add', 'api', '-p', 'npm');
        expect(stdout).toContain('older or different');
        expect(stdout).toContain('  @playwright/test ^1.50.0 (needs ^1.57.0)');
        for (const name of ['@playwright/test', '@hey-api/openapi-ts', 'zod']) {
            expect(stdout).toMatch(new RegExp(`npm install .*${name}@`, 'u'));
        }
    });

    test.each(['latest', 'workspace:*', 'catalog:', '*', '>=1.70 <2', '^1.50.0 || ^1.70.0'])(
        'leaves a listed version it cannot judge alone: %s',
        async (range) => {
            await writeFile(
                path.join(dir, 'package.json'),
                JSON.stringify({ devDependencies: { '@playwright/test': range } }),
            );
            const { stdout } = await run('add', 'pom', '-p', 'npm');
            expect(stdout).not.toContain('@playwright/test@');
            expect(stdout).not.toContain('older or different');
        },
    );

    test('mentions the browsers, which it does not install', async () => {
        const { stdout } = await run('add', 'pom', '-p', 'npm');
        expect(stdout).toContain('npx playwright install');
    });

    test('uses the package manager of the lockfile', async () => {
        await writeFile(path.join(dir, 'yarn.lock'), '');
        expect((await run('add', 'pom')).stdout).toContain('yarn add --dev --exact');
    });

    test('takes a directory', async () => {
        const project = path.join(dir, 'packages', 'my e2e');
        await mkdir(project, { recursive: true });
        await writeFile(path.join(project, 'package.json'), '{}');
        const { stdout, code } = await run('add', 'pom', 'packages/my e2e');
        expect(code).toBe(0);
        expect(stdout).toContain(`cd ${shellQuote('packages/my e2e')}`);
        expect(await readdir(path.join(project, 'tests'))).toContain('pages');
    });

    describe('a project without its own package.json', () => {
        const app = 'apps/shop-e2e';
        const useApp = async (files: Readonly<Record<string, string>>): Promise<void> => {
            for (const [file, content] of Object.entries(files)) {
                await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
                await writeFile(path.join(dir, file), content);
            }
        };

        test('uses the one above, and says so', async () => {
            await useApp({
                [`${app}/project.json`]: '{}',
                [`${app}/playwright.config.ts`]: "export default { testDir: './e2e' };",
            });
            const { stdout, code } = await run('add', 'pom', app, '-p', 'npm');
            expect(code).toBe(0);
            const files = await snapshot();
            expect(Object.keys(files)).toContain(path.normalize(`${app}/e2e/pages/index.ts`));
            expect(files['package.json']).toBe(EXISTING['package.json'] ?? '');
            expect(stdout).toContain('no package.json of its own');
            // The system can write the temporary folder in two ways, so only its name is compared.
            const named = /below in this folder:\n {2}(.+)/u.exec(stdout)?.[1] ?? '';
            expect(path.basename(named)).toBe(path.basename(dir));
            expect(stdout).toContain(`"ui:generate": "cd ${app} && pw-booty-strap generate-ui",`);
            expect(stdout).toContain("    pages: 'e2e/pages/index.ts',");
            expect(stdout).not.toContain('@playwright/test@');
            // The commands are for the root, where this ran.
            expect(stdout).not.toContain(`  cd ${app}\n`);
            expect(stdout).toContain('  npm run ui:generate');
        });

        test('a config is created when it has none, whatever other projects use', async () => {
            await useApp({
                [`${app}/project.json`]: '{}',
                'package.json': JSON.stringify({
                    scripts: { other: 'playwright test -c apps/other/ci.config.ts' },
                }),
            });
            await run('add', 'pom', app);
            expect(Object.keys(await snapshot())).toContain(
                path.normalize(`${app}/playwright.config.ts`),
            );
        });

        test('a config of its own that a script above names is found', async () => {
            await useApp({
                [`${app}/project.json`]: '{}',
                [`${app}/ci.config.ts`]: "export default { testDir: './specs' };",
                'package.json': JSON.stringify({
                    scripts: { shop: `playwright test -c ${app}/ci.config.ts` },
                }),
            });
            const { stdout } = await run('add', 'pom', app);
            expect(stdout).toContain('  specs/pages/index.ts');
            expect(stdout).toContain(
                `cd ${app} && pw-booty-strap generate-ui --config ci.config.ts`,
            );
        });

        test('a second project gets a script name of its own', async () => {
            await useApp({
                'apps/my e2e/project.json': '{}',
                'package.json': JSON.stringify({ scripts: { 'ui:generate': 'for another' } }),
            });
            const { stdout } = await run('add', 'pom', 'apps/my e2e', '-p', 'npm');
            expect(stdout).toContain(
                String.raw`"ui:generate:my e2e": "cd \"apps/my e2e\" && pw-booty-strap generate-ui",`,
            );
        });

        test.each([
            ['', true],
            ['playwright/.auth/', true],
            ['**/playwright/.auth/', false],
        ])('.gitignore above with "%s"', async (line, isAsked) => {
            await useApp({ [`${app}/project.json`]: '{}', '.gitignore': `${line}\n` });
            const { stdout } = await run('add', 'auth', app);
            expect(stdout.includes('  **/playwright/.auth/')).toBe(isAsked);
        });

        test('a folder that is no project is refused, and nothing is written', async () => {
            const before = await snapshot();
            const { stderr, code } = await run('add', 'pom', 'apps/mistyped');
            expect(code).toBe(2);
            expect(stderr).toContain('playwright.config.ts or a project.json');
            expect(await snapshot()).toEqual(before);
        });
    });

    test('prints the flag that a workspace root needs', async () => {
        await writeFile(path.join(dir, 'pnpm-workspace.yaml'), '');
        const { stdout } = await run('add', 'pom', '-p', 'pnpm');
        expect(stdout).toContain('pnpm add --save-dev --save-exact --workspace-root ');
    });

    test('refuses a folder without a package.json', async () => {
        await rm(path.join(dir, 'package.json'));
        const before = await snapshot();
        const { stderr, code } = await run('add', 'pom');
        expect(code).toBe(2);
        expect(stderr).toContain('There is no package.json');
        expect(stderr).toContain('pw-booty-strap <directory>');
        expect(await snapshot()).toEqual(before);
    });

    test.each([
        [[], 'add needs to know what to add'],
        [['pon'], 'Did you mean pom?'],
        [['pom', 'a', 'b'], 'at most one directory, got 2: a, b'],
        [['pom', 'api', 'pom'], 'pom is named twice'],
        [['pom', 'apo'], 'There is no folder "apo". Did you mean api?'],
        [['pom', '--dry-rn'], 'Did you mean --dry-run?'],
        [['pom', '-p', 'pip'], 'Unknown package manager'],
    ])('add %p exits 2', async (args, message) => {
        const { stderr, code } = await run('add', ...args);
        expect(code).toBe(2);
        expect(stderr).toContain(message);
        expect(await snapshot()).toEqual({ ...EXISTING });
    });

    test('after an option is rejected, not scaffolded', async () => {
        const { stderr, code } = await run('--verbose', 'add');
        expect(code).toBe(2);
        expect(stderr).toContain('add must come first');
        expect(await snapshot()).toEqual({ ...EXISTING });
    });
});
