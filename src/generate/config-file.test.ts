import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rejectionOf } from '../lib/testing/rejection-of.ts';
import {
    assertGenerationRuntime,
    findConfigFile,
    loadApiSettings,
    loadRunSettings,
    loadUiSettings,
} from './config-file.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

let dir = '';
beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pw-config-'));
});
afterEach(async () => {
    await removeFolder(dir);
});

describe('assertGenerationRuntime', () => {
    test('accepts Node 22.18 and newer', () => {
        expect(() => {
            assertGenerationRuntime({ node: '22.18.0' });
        }).not.toThrow();
        expect(() => {
            assertGenerationRuntime({ node: '26.1.0' });
        }).not.toThrow();
    });

    test('rejects older Node, naming the minimum', () => {
        expect(() => {
            assertGenerationRuntime({ node: '22.17.1' });
        }).toThrow('22.18');
        expect(() => {
            assertGenerationRuntime({ node: '20.19.0' });
        }).toThrow('22.18');
    });

    test('accepts Bun, whatever Node version it reports', () => {
        expect(() => {
            assertGenerationRuntime({ node: '20.0.0', bun: '1.4.4' });
        }).not.toThrow();
    });
});

describe('findConfigFile', () => {
    test('finds the file that Playwright would load, and names .ts when there is none', async () => {
        expect(findConfigFile(dir)).toBe('playwright.config.ts');
        for (const extension of ['cjs', 'cts', 'mjs', 'mts', 'js', 'ts']) {
            await writeFile(join(dir, `playwright.config.${extension}`), '');
            expect(findConfigFile(dir)).toBe(`playwright.config.${extension}`);
        }
    });
});

/** Writes files into the project and returns the API settings that Node reads from one of them. */
async function settingsFrom(
    files: Readonly<Record<string, string>>,
    file: string,
    manifest: object = { type: 'module' },
): Promise<unknown> {
    await writeFile(join(dir, 'package.json'), JSON.stringify(manifest));
    // Stands in for the installed package, which needs a build.
    await writeFile(
        join(dir, 'define-config.js'),
        `const KEY = Symbol.for('pw-booty-strap.api-settings');\n` +
            `export const defineConfig = ({ api, apiOptions, ...rest }) =>\n` +
            `    Object.defineProperty(rest, KEY, { value: { api, apiOptions } });\n`,
    );
    for (const [name, content] of Object.entries(files)) {
        await writeFile(join(dir, name), content);
    }
    // Bun loads all of these by itself, so Node does it here.
    const script =
        'const { loadApiSettings } = await import(process.argv[1]);' +
        'const show = (value) => process.stdout.write(JSON.stringify(value));' +
        'await loadApiSettings(process.argv[2], process.argv[3]).then(show, (error) => show(error.message));';
    const { stdout, stderr } = Bun.spawnSync([
        'node',
        '--input-type=module',
        '-e',
        script,
        pathToFileURL(join(import.meta.dir, 'config-file.ts')).href,
        file,
        dir,
    ]);
    if (stdout.length === 0) {
        throw new Error(stderr.toString());
    }
    return JSON.parse(stdout.toString());
}

/** A config that needs what Playwright allows and Node alone does not. */
const CONFIG = `import { defineConfig } from './define-config';
import { SCHEMA } from './env.js';

export default defineConfig({ testDir: './tests', api: { shop: { schema: SCHEMA } } });
`;
const ENV = "export const SCHEMA: string = 'shop.yaml';\n";

describe('loadApiSettings', () => {
    test.each([
        ['an ES module project', { type: 'module' }],
        ['a CommonJS project', { type: 'commonjs' }],
        ['a project that does not say', {}],
    ])('loads a .ts config in %s', async (_name, manifest) => {
        expect(
            await settingsFrom(
                { 'playwright.config.ts': CONFIG, 'env.ts': ENV },
                'playwright.config.ts',
                manifest,
            ),
        ).toEqual({
            settings: { api: { shop: { schema: 'shop.yaml' } } },
            testDir: join(dir, 'tests'),
        });
    });

    test('loads a .js config with ES module syntax in a CommonJS project', async () => {
        expect(
            await settingsFrom(
                { 'playwright.config.js': CONFIG, 'env.ts': ENV },
                'playwright.config.js',
                { type: 'commonjs' },
            ),
        ).toEqual({
            settings: { api: { shop: { schema: 'shop.yaml' } } },
            testDir: join(dir, 'tests'),
        });
    });

    test('loads a config written as CommonJS', async () => {
        const config = `const { defineConfig } = require('./define-config');
module.exports = defineConfig({ api: { shop: {} } });
`;
        expect(
            await settingsFrom({ 'playwright.config.js': config }, 'playwright.config.js', {
                type: 'commonjs',
            }),
        ).toEqual({ settings: { api: { shop: {} } } });
    });

    test('gives an ES module the CommonJS variables, unless it declares its own', async () => {
        const config = `import { basename } from 'node:path';
import { defineConfig } from './define-config.js';
const __filename = 'mine';
const { type } = require('./package.json');
export default defineConfig({
    api: { shop: { schema: [__filename, type, String(basename(__dirname).startsWith('pw-config-'))] } },
});
`;
        expect(
            await settingsFrom({ 'playwright.config.ts': config }, 'playwright.config.ts', {
                type: 'commonjs',
            }),
        ).toEqual({
            settings: { api: { shop: { schema: ['mine', 'commonjs', 'true'] } } },
        });
    });

    test.each([
        ['imports', "import { __dirname } from './paths.js';"],
        ['imports among others', "import {\n    other,\n    __dirname,\n} from './paths.js';"],
        [
            'takes out of an object',
            "import * as paths from './paths.js';\nconst { __dirname } = paths;",
        ],
        ['imports for another', "import { other as __dirname } from './paths.js';"],
    ])('leaves alone a CommonJS variable that a config %s', async (_how, line) => {
        const config = `${line}
import { defineConfig } from './define-config.js';
export default defineConfig({ api: { shop: { schema: __dirname } } });
`;
        const paths = "export const __dirname = 'mine';\nexport const other = 'mine';\n";
        expect(
            await settingsFrom(
                { 'playwright.config.ts': config, 'paths.ts': paths },
                'playwright.config.ts',
            ),
        ).toMatchObject({ settings: { api: { shop: { schema: 'mine' } } } });
    });

    test('still gives a CommonJS variable that is imported under another name', async () => {
        const config = `import { __dirname as root } from './paths.js';
import { defineConfig } from './define-config.js';
export default defineConfig({ api: { shop: { schema: [root, typeof __dirname, String(root === __dirname)] } } });
`;
        expect(
            await settingsFrom(
                { 'playwright.config.ts': config, 'paths.ts': "export const __dirname = 'mine';" },
                'playwright.config.ts',
            ),
        ).toMatchObject({ settings: { api: { shop: { schema: ['mine', 'string', 'false'] } } } });
    });

    test('finds the folder of the tests in the first project when the config names none', async () => {
        const config = `import { defineConfig } from './define-config.js';
export default defineConfig({
    projects: [{ name: 'setup' }, { testDir: 'e2e' }, { testDir: 'other' }],
    api: { shop: {} },
});
`;
        expect(
            await settingsFrom({ 'playwright.config.ts': config }, 'playwright.config.ts'),
        ).toMatchObject({ testDir: join(dir, 'e2e') });
    });

    test.each([
        [
            'a type without `type`',
            "import { IEnv } from './env';\nexport default {};",
            'import type',
        ],
        ['a path alias', "import '@/env';\nexport default {};", 'path alias'],
        ['an enum', 'enum E { A }\nexport default { E };', 'constant'],
    ])('explains %s', async (_name, config, hint) => {
        const message = await settingsFrom(
            { 'c.ts': config, 'env.ts': 'export interface IEnv { readonly a: string }' },
            'c.ts',
        );
        expect(message).toContain('Could not load');
        expect(message).toContain(hint);
    });

    test('reports a missing file', async () => {
        expect(await rejectionOf(loadApiSettings('nope.ts', dir))).toContain(
            'Config file not found',
        );
    });

    test('reports a missing default export', async () => {
        await writeFile(join(dir, 'c.mjs'), 'export const x = 1;\n');
        expect(await rejectionOf(loadApiSettings('c.mjs', dir))).toContain('default export');
    });

    test('reports a config that cannot be imported, naming the file', async () => {
        await writeFile(join(dir, 'c.mjs'), 'export default {;\n');
        expect(await rejectionOf(loadApiSettings('c.mjs', dir))).toContain('Could not load');
    });

    test('says how to add an API to a config that has none', async () => {
        await writeFile(join(dir, 'c.mjs'), "export default { testDir: './tests' };\n");
        expect(await rejectionOf(loadApiSettings('c.mjs', dir))).toContain('has no `api`');
    });

    test('returns the settings and the folder of the tests, beside the config file', async () => {
        const settings = "[Symbol.for('pw-booty-strap.api-settings')]: { api: { shop: {} } }";
        const cases = { a: "testDir: 'e2e',", b: "projects: [{}, { testDir: 'e2e' }],", c: '' };
        for (const [name, setting] of Object.entries(cases)) {
            await writeFile(
                join(dir, `${name}.mjs`),
                `export default { ${setting} ${settings} };\n`,
            );
            expect(await loadApiSettings(`${name}.mjs`, dir)).toEqual({
                settings: { api: { shop: {} } },
                testDir: setting === '' ? undefined : join(dir, 'e2e'),
            });
        }
    });

    test("notices `api` given to Playwright's own defineConfig", async () => {
        await writeFile(join(dir, 'c.mjs'), 'export default { api: { shop: {} } };\n');
        expect(await rejectionOf(loadApiSettings('c.mjs', dir))).toContain(
            "not from '@playwright/test'",
        );
    });
});

describe('loadUiSettings', () => {
    const entryPoint = pathToFileURL(join(import.meta.dir, '..', 'index.ts')).href;
    const load = async (settings: string) => {
        await writeFile(
            join(dir, 'playwright.config.ts'),
            `import { defineConfig } from '${entryPoint}';\nexport default defineConfig(${settings});\n`,
        );
        return loadUiSettings('playwright.config.ts', dir);
    };

    test('returns `ui`, the APIs and the folder of the tests', async () => {
        const loaded = await load(
            "{ testDir: 'e2e', ui: { pages: 'p.ts' }, api: { shop: {} }, apiOptions: { output: 'c' } }",
        );

        expect(loaded).toEqual({
            ui: { pages: 'p.ts' },
            apis: ['shop'],
            apiOutput: 'c',
            testDir: join(dir, 'e2e'),
        });
    });

    test('has a default for everything', async () => {
        expect(await load('{}')).toEqual({
            ui: undefined,
            apis: [],
            apiOutput: 'tests/api',
            testDir: join(dir, 'tests'),
        });
    });

    test("asks for this package's defineConfig, which runs the page reader", async () => {
        await writeFile(join(dir, 'playwright.config.ts'), 'export default { ui: {} };\n');

        expect(await rejectionOf(loadUiSettings('playwright.config.ts', dir))).toContain(
            "Import it from 'pw-booty-strap'",
        );
    });
});

describe('loadRunSettings', () => {
    /** Loads a config with these settings. */
    const load = async (settings: string): ReturnType<typeof loadRunSettings> => {
        const file = join(dir, 'playwright.config.mjs');
        await writeFile(file, `export default { ${settings} };\n`);
        return loadRunSettings(file);
    };
    const apis = "[Symbol.for('pw-booty-strap.api-settings')]: { api: { shop: {} } }";

    test('a config that says nothing runs Chromium and keeps no report', async () => {
        expect(await load('')).toEqual({
            browsers: ['chromium'],
            report: undefined,
            hasApis: false,
        });
    });

    test('lists what each project starts, each once', async () => {
        const { browsers } = await load(`
            use: { browserName: 'firefox' },
            projects: [
                { name: 'plain' },
                { name: 'phone', use: { browserName: undefined, defaultBrowserType: 'webkit' } },
                { name: 'edge', use: { browserName: 'chromium', channel: 'msedge' } },
                { name: 'again', use: { browserName: 'firefox' } },
            ]`);
        expect(browsers).toEqual(['firefox', 'webkit', 'msedge']);
    });

    test('leaves out the project for API tests, which starts no browser', async () => {
        const projects =
            "projects: [{ name: 'api' }, { name: 'a', use: { browserName: 'webkit' } }]";
        expect(await load(`${apis}, ${projects}`)).toMatchObject({
            browsers: ['webkit'],
            hasApis: true,
        });
    });

    test.each([
        ["'html'", 'playwright-report'],
        ["[['list'], ['html', { open: 'never' }]]", 'playwright-report'],
        ["[['html', { outputFolder: 'out/html' }]]", 'out/html'],
        ["[['list']]", undefined],
    ])('finds the report of %s', async (reporter, folder) => {
        const { report } = await load(`reporter: ${reporter}`);
        expect(report).toBe(folder === undefined ? undefined : join(dir, folder));
    });
});
