import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { GENERATED_MARKER } from '../generate/index.ts';
import { UI_TEST_KINDS } from '../ui/settings.ts';
import { resolveOptions } from './options.ts';
import {
    apiConfigLines,
    identitiesLines,
    siteAddressLines,
    uiConfigLines,
} from './config-settings.ts';
import {
    GENERATOR_PACKAGES,
    localPackageFor,
    FIXED_JS_YAML,
    ownManifest,
    renderProject,
    type IGeneratedFile,
} from './templates.ts';

/** Returns the contents of one generated file, failing the test if it is missing. */
const contentOf = (files: readonly IGeneratedFile[], path: string): string => {
    const file = files.find((candidate) => candidate.path === path);
    if (file === undefined) {
        throw new Error(`${path} was not generated`);
    }
    return file.content;
};

describe('renderProject', () => {
    test('generates the expected files', async () => {
        const files = await renderProject(
            resolveOptions({ targetDir: 'demo', packageManager: 'npm' }),
        );
        expect(files.map((file) => file.path)).toEqual([
            '.env.example',
            '.gitignore',
            'env.ts',
            'package.json',
            'playwright.config.ts',
            'tests/example.spec.ts',
            'tsconfig.json',
        ]);
    });

    test.each([{}, { api: true }, { api: true, auth: true, pom: true }])(
        'fills in every placeholder for %o',
        async (flags) => {
            const files = await renderProject(resolveOptions({ targetDir: 'demo', ...flags }));
            for (const file of files) {
                expect(file.content).not.toContain('{{');
            }
        },
    );

    test('is deterministic', async () => {
        const options = resolveOptions({ targetDir: 'demo', browsers: 'chromium,webkit' });
        expect(await renderProject(options)).toEqual(await renderProject(options));
    });

    test('config delegates browser selection to the environment module', async () => {
        const options = resolveOptions({ targetDir: 'demo', browsers: 'firefox,iPhone 15' });
        const files = await renderProject(options);
        expect(contentOf(files, 'playwright.config.ts')).toContain('browsers: ENV.BROWSERS');
        expect(contentOf(files, 'env.ts')).toContain("default: ['firefox', 'iPhone 15']");
        expect(contentOf(files, 'package.json')).toContain('playwright install firefox webkit');
    });

    test.each([false, true])('documents the settings it reads with auth=%s', async (auth) => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo', auth }));
        const example = contentOf(files, '.env.example');
        const variables = [...example.matchAll(/^(?:# )?([A-Z_]+)=/gmu)].map((match) => match[1]);
        expect(variables).toEqual([
            'BASE_URL',
            'BROWSERS',
            'CI',
            ...(auth ? ['EXAMPLE_CLIENT_SECRET'] : []),
        ]);
        expect(files.some(({ path }) => path === '.env')).toBe(false);
    });

    test('package.json is valid JSON named after the directory', async () => {
        const options = resolveOptions({ targetDir: 'My Tests!' });
        const pkg: unknown = JSON.parse(contentOf(await renderProject(options), 'package.json'));
        expect(pkg).toMatchObject({ name: 'my-tests' });
    });

    test('uses the chosen package manager for browser installs', async () => {
        const options = resolveOptions({ targetDir: 'demo', packageManager: 'pnpm' });
        const pkg = contentOf(await renderProject(options), 'package.json');
        expect(pkg).toContain('pnpm exec playwright install chromium');
    });
});

describe('renderProject with lint', () => {
    test('adds ESLint, with TypeScript 7 beside the version that it needs', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo', lint: true }));
        const config = contentOf(files, 'eslint.config.mjs');
        expect(config).toContain("files: ['tests/**/*.ts']");
        expect(config).toContain("'@typescript-eslint/no-floating-promises': 'error'");
        expect(config).not.toContain('{{');
        expect(JSON.parse(contentOf(files, 'package.json'))).toMatchObject({
            scripts: {
                lint: 'eslint .',
                typecheck: 'node node_modules/typescript7/bin/tsc --noEmit',
            },
            devDependencies: { typescript: '^6.0.3', typescript7: 'npm:typescript@^7.1.2' },
        });
    });

    test('is off by default, with one TypeScript', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo' }));
        expect(files.some((file) => file.path.includes('eslint'))).toBe(false);
        const text = contentOf(files, 'package.json');
        expect(text).toContain('"typecheck": "tsc --noEmit"');
        expect(text).not.toMatch(/eslint|typescript7/u);
    });
});

describe('renderProject with pom', () => {
    test('is off by default: no page objects or optional UI dependencies', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo' }));
        expect(files.some((file) => file.path.includes('pages/'))).toBe(false);
        const text = contentOf(files, 'package.json');
        expect(text).not.toContain('@axe-core/playwright');
        expect(() => {
            JSON.parse(text);
        }).not.toThrow();
    });

    test('adds the page objects and a valid dependency', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo', pom: true }));
        const paths = files.map((file) => file.path);
        expect(paths).toContain('tests/pages/example.page.ts');
        expect(paths).toContain('tests/pages/page-data.ts');
        expect(paths).toContain('tests/example-pom.spec.ts');
        expect(paths).toEqual([...paths].sort((a, b) => a.localeCompare(b)));
        const text = contentOf(files, 'package.json');
        expect(JSON.parse(text)).toBeObject();
        expect(text).toMatch(/"pw-booty-strap": "\^\d+\.\d+\.\d+[^"]*",/u);
        expect(text).toContain('"@axe-core/playwright": "^4.14.1"');
        expect(text).toContain('"lighthouse": "^13.9.1"');
        expect(text).toContain('"ui:generate": "pw-booty-strap generate-ui"');
        expect(contentOf(files, 'playwright.config.ts')).toMatch(/^ {2}ui: \{$/mu);
    });

    test('has Lighthouse tests, each check with a switch, only when it has Chromium', async () => {
        const filesOf = async (browsers: string) =>
            renderProject(resolveOptions({ targetDir: 'demo', pom: true, browsers }));
        const withChromium = await filesOf('firefox,chromium');
        const config = contentOf(withChromium, 'playwright.config.ts');
        for (const kind of UI_TEST_KINDS.filter((entry) => entry !== 'lighthouse')) {
            expect(config).toContain(`\n    ${kind}: true, // `);
        }
        expect(config).toMatch(/^ {4}lighthouse: \{$/mu);
        for (const line of [
            'performance: 50,',
            "accessibility: 'report',",
            'bestPractices: 80,',
            'seo: 80,',
            "agenticBrowsing: 'report',",
        ]) {
            expect(config.split(`\n        ${line}`)).toHaveLength(3);
        }
        expect(config).toContain('      desktop: {');
        expect(config).toContain('      mobile: {');

        const without = await filesOf('firefox');
        const other = contentOf(without, 'playwright.config.ts');
        expect(other).toContain('    lighthouse: false, // Lighthouse needs Chromium');
        expect(other).not.toContain('lighthouseOptions');
        expect(other).not.toContain('TAGS.check.performance');
        expect(contentOf(without, 'package.json')).not.toContain('"lighthouse"');
    });

    test('has the index that `ui:generate` writes for its page objects', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo', pom: true }));
        expect(contentOf(files, 'playwright.config.ts')).toContain(
            "pages: 'tests/pages/*.page.ts'",
        );
        expect(contentOf(files, 'tests/pages/index.ts')).toBe(
            `${GENERATED_MARKER}\nexport * from './example.page.js';\n`,
        );
    });

    test('types the page data with the test that the project uses', async () => {
        const dataOf = async (flags: object) =>
            contentOf(
                await renderProject(resolveOptions({ targetDir: 'demo', pom: true, ...flags })),
                'tests/pages/page-data.ts',
            );
        expect(await dataOf({})).toContain("{ TPageData, test } from 'pw-booty-strap/pom'");
        expect(await dataOf({ api: true })).toContain("{ test } from '../api/index.js'");
    });
});

describe('generated Playwright projects', () => {
    const configOf = async (flags: object): Promise<string> => {
        const options = resolveOptions({ targetDir: 'demo', ...flags });
        return contentOf(await renderProject(options), 'playwright.config.ts');
    };

    test('delegates routing to defineConfig', async () => {
        const config = await configOf({ api: true, pom: true, browsers: 'firefox,webkit' });
        expect(config).toContain('browsers: ENV.BROWSERS');
        expect(config).not.toContain('projects:');
    });

    test('name only the kinds of test that the project has', async () => {
        expect(await configOf({ api: true })).not.toContain('accessibility');
        expect(await configOf({ pom: true })).not.toContain('TAGS.layer.api');
        for (const flags of [{}, { auth: true }]) {
            expect(await configOf(flags)).not.toContain('TAGS');
        }
    });

    test('come with a file for tags of your own', async () => {
        const pathsOf = async (flags: object) =>
            (await renderProject(resolveOptions({ targetDir: 'demo', ...flags }))).map(
                (file) => file.path,
            );
        expect(await pathsOf({ api: true, pom: true })).toContain('tests/tags.ts');
        expect(await pathsOf({ auth: true })).not.toContain('tests/tags.ts');
    });
});

describe('renderProject with yarn', () => {
    test('selects node_modules, as TypeScript cannot use Plug and Play', async () => {
        const options = resolveOptions({ targetDir: 'demo', packageManager: 'yarn' });
        expect(contentOf(await renderProject(options), '.yarnrc.yml')).toContain(
            'nodeLinker: node-modules',
        );
    });

    for (const packageManager of ['bun', 'npm', 'pnpm']) {
        test(`adds nothing for ${packageManager}`, async () => {
            const files = await renderProject(
                resolveOptions({ targetDir: 'demo', packageManager }),
            );
            expect(files.map((file) => file.path)).not.toContain('.yarnrc.yml');
        });
    }
});

describe('renderProject with auth', () => {
    test('adds identities, an example spec and the dependency', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo', auth: true }));
        const paths = files.map((file) => file.path);
        expect(paths).toContain('tests/auth/identities.ts');
        expect(paths).toContain('tests/auth/example-auth.spec.ts');
        expect(contentOf(files, '.gitignore')).toContain('playwright/.auth/');
        expect(contentOf(files, 'package.json')).toContain('"pw-booty-strap": "^');
        expect(contentOf(files, 'package.json')).not.toContain('"zod"');
    });

    test('combines with api and pom without collisions', async () => {
        const options = resolveOptions({ targetDir: 'demo', auth: true, api: true, pom: true });
        const files = await renderProject(options);
        const text = contentOf(files, 'package.json');
        expect(JSON.parse(text)).toBeObject();
        expect(text.match(/"pw-booty-strap":/gu)).toHaveLength(1);
    });
});

describe('renderProject with api', () => {
    test('is off by default with the toolkit config', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo' }));
        const config = contentOf(files, 'playwright.config.ts');
        expect(config).toContain("import { defineConfig } from 'pw-booty-strap';");
        expect(config).not.toContain('api');
        expect(contentOf(files, 'package.json')).not.toContain('api:generate');
    });

    test('adds the API to the one config file, the schema folder, the script and the dependencies', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo', api: true }));
        const paths = files.map((file) => file.path);
        expect(paths.filter((file) => file.includes('.config.'))).toEqual(['playwright.config.ts']);
        const config = contentOf(files, 'playwright.config.ts');
        expect(config).toContain("import { defineConfig } from 'pw-booty-strap';");
        expect(config).toContain("api: { example: { schema: 'docs/api-schema/example.yaml' } },");
        expect(paths).toContain('docs/api-schema/README.md');
        expect(paths).toContain('docs/api-schema/example.yaml');
        const text = contentOf(files, 'package.json');
        const manifest: unknown = JSON.parse(text);
        expect(manifest).toBeObject();
        expect(text).toContain('"api:generate": "pw-booty-strap generate-api"');
        expect(text).not.toContain('"generate"');
        expect(text).toMatch(/"pw-booty-strap": "\^\d+\.\d+\.\d+[^"]*",/u);
        expect(text).toContain('"zod": "^4.0.0"');
    });

    test('with page objects too, one script generates everything', async () => {
        const files = await renderProject(
            resolveOptions({ targetDir: 'demo', api: true, pom: true }),
        );
        expect(JSON.parse(contentOf(files, 'package.json'))).toMatchObject({
            scripts: {
                generate: 'pw-booty-strap generate',
                'api:generate': 'pw-booty-strap generate-api',
                'ui:generate': 'pw-booty-strap generate-ui',
            },
        });
    });
});

/** Parses JSON text into an untyped record, or an empty record if it is not an object. */
const parseRecord = (text: string): Record<string, unknown> => {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? { ...parsed } : {};
};

/** Reads a JSON file and returns it as an untyped record. */
const readJsonRecord = async (file: URL): Promise<Record<string, unknown>> =>
    parseRecord(await readFile(file, 'utf8'));

/** Reads one string-valued entry of a nested record such as `devDependencies`. */
const entryOf = (record: Record<string, unknown>, section: string, name: string): unknown => {
    const entries = record[section];
    return typeof entries === 'object' && entries !== null
        ? Object.entries(entries).find(([key]) => key === name)?.[1]
        : undefined;
};

describe('generated reporter and trace settings', () => {
    const configOf = async (flags: object): Promise<string> => {
        const options = resolveOptions({ targetDir: 'demo', ...flags });
        return contentOf(await renderProject(options), 'playwright.config.ts');
    };

    for (const flags of [{ api: true }, { auth: true }, { api: true, auth: true, pom: true }]) {
        test(`default to list and no trace, with opt-ins, for ${JSON.stringify(flags)}`, async () => {
            const config = await configOf(flags);
            expect(config).toMatch(/^ {2}reporter: 'list',$/mu);
            expect(config).toMatch(/^ {2}\/\/ reporter: 'html',$/mu);
            expect(config).toMatch(/^ {4}trace: 'off',$/mu);
            expect(config).toMatch(/^ {4}\/\/ trace: 'on-first-retry',$/mu);
            expect(config).toContain('secrets');
        });
    }

    for (const flags of [{}, { pom: true }]) {
        test(`stay HTML and on-first-retry for ${JSON.stringify(flags)}`, async () => {
            const config = await configOf(flags);
            expect(config).toMatch(/^ {2}reporter: 'html',$/mu);
            expect(config).not.toContain("'list'");
            expect(config).toMatch(/^ {4}trace: 'on-first-retry',$/mu);
            expect(config).not.toContain("'off'");
        });
    }
});

describe('generated .gitignore', () => {
    test('ignores env files but keeps .env.example', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo' }));
        const lines = contentOf(files, '.gitignore').split('\n');
        expect(lines).toContain('.env');
        expect(lines).toContain('.env.*');
        expect(lines.indexOf('!.env.example')).toBeGreaterThan(lines.indexOf('.env.*'));
    });

    test('ignores the state that Yarn writes when it installs', async () => {
        const files = await renderProject(resolveOptions({ targetDir: 'demo' }));
        expect(contentOf(files, '.gitignore').split('\n')).toContain('.yarn/install-state.gz');
    });
});

describe('package name', () => {
    /** Renders the generated package name for a directory. */
    const nameFor = async (targetDir: string): Promise<unknown> => {
        const files = await renderProject(resolveOptions({ targetDir }));
        return parseRecord(contentOf(files, 'package.json'));
    };

    test('never equals the dependency name', async () => {
        expect(await nameFor('pw-booty-strap')).toMatchObject({ name: 'playwright-tests' });
        expect(await nameFor('PW Booty Strap')).toMatchObject({ name: 'playwright-tests' });
    });

    test('respects the 214 character npm limit', async () => {
        const pkg = await nameFor(`${'a'.repeat(213)}-${'b'.repeat(50)}`);
        expect(pkg).toMatchObject({ name: 'a'.repeat(213) });
    });
});

describe('template versions agree with the root package.json', () => {
    test('dependency ranges are compatible', async () => {
        const root = await readJsonRecord(new URL('../../package.json', import.meta.url));
        const files = await renderProject(resolveOptions({ targetDir: 'demo', api: true }));
        const generated = parseRecord(contentOf(files, 'package.json'));
        for (const name of ['@playwright/test', 'typescript', 'zod']) {
            const range = entryOf(generated, 'devDependencies', name);
            const tested = entryOf(root, 'devDependencies', name);
            expect(typeof range).toBe('string');
            expect(typeof tested).toBe('string');
            if (typeof range === 'string' && typeof tested === 'string') {
                expect(Bun.semver.satisfies(tested, range)).toBe(true);
            }
        }
        expect(entryOf(generated, 'devDependencies', '@playwright/test')).toBe(
            entryOf(root, 'peerDependencies', '@playwright/test'),
        );
    });

    test('engines.node comes from the root engines', async () => {
        const root = await readJsonRecord(new URL('../../package.json', import.meta.url));
        const files = await renderProject(resolveOptions({ targetDir: 'demo' }));
        const generated = parseRecord(contentOf(files, 'package.json'));
        expect(entryOf(generated, 'engines', 'node')).toBe(entryOf(root, 'engines', 'node'));
        expect(entryOf(generated, 'engines', 'node')).toBeString();
    });
});

describe('generator packages', () => {
    test('are optional peers, pinned to exactly the version developed against', async () => {
        const root = await readJsonRecord(new URL('../../package.json', import.meta.url));
        const { generatorVersions } = await ownManifest();
        for (const name of GENERATOR_PACKAGES) {
            const version = generatorVersions[name];
            expect(version).toMatch(/^\d/u);
            expect(entryOf(root, 'peerDependencies', name)).toBe(version);
            expect(entryOf(root, 'devDependencies', name)).toBe(version);
            expect(entryOf(root, 'peerDependenciesMeta', name)).toEqual({ optional: true });
            expect(entryOf(root, 'dependencies', name)).toBeUndefined();
        }
    });

    test('are added by --api at the same version, and by nothing else', async () => {
        const { generatorVersions } = await ownManifest();
        const withApi = await renderProject(resolveOptions({ targetDir: 'demo', api: true }));
        const without = await renderProject(
            resolveOptions({ targetDir: 'demo', pom: true, auth: true }),
        );
        for (const name of GENERATOR_PACKAGES) {
            const generated = parseRecord(contentOf(withApi, 'package.json'));
            expect(entryOf(generated, 'devDependencies', name)).toBe(generatorVersions[name]);
            expect(contentOf(without, 'package.json')).not.toContain(name);
        }
    });
});

describe('the js-yaml of the generator packages', () => {
    test('is replaced with --api and npm, and in no other project', async () => {
        const overridesWith = async (options: object): Promise<unknown> => {
            const files = await renderProject(resolveOptions({ targetDir: 'demo', ...options }));
            return parseRecord(contentOf(files, 'package.json'))['overrides'];
        };
        expect(await overridesWith({ api: true, packageManager: 'npm' })).toEqual({
            '@hey-api/json-schema-ref-parser': { 'js-yaml': FIXED_JS_YAML },
        });
        expect(
            await overridesWith({ pom: true, auth: true, packageManager: 'npm' }),
        ).toBeUndefined();
        for (const packageManager of ['bun', 'pnpm', 'yarn']) {
            expect(await overridesWith({ api: true, packageManager })).toBeUndefined();
        }
    });

    test('still needs replacing: if not, delete FIXED_JS_YAML and its part of the guide', async () => {
        const parser = await readJsonRecord(
            new URL(
                '../../node_modules/@hey-api/json-schema-ref-parser/package.json',
                import.meta.url,
            ),
        );
        const wanted = String(entryOf(parser, 'dependencies', 'js-yaml'));
        expect(Bun.semver.satisfies(wanted, FIXED_JS_YAML)).toBe(false);
    });

    test('has the same range in the guide', async () => {
        const guide = await readFile(
            new URL('../../docs/troubleshooting.md', import.meta.url),
            'utf8',
        );
        const ranges = [...guide.matchAll(/js-yaml['"]: "?(\^[\d.]+)/gu)].map(([, range]) => range);
        expect(ranges).toEqual([FIXED_JS_YAML, FIXED_JS_YAML, FIXED_JS_YAML]);
    });
});

describe('localPackageFor', () => {
    test('points at this checkout when a layer depends on it', async () => {
        const manifest: unknown = JSON.parse(
            await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
        );
        const local = await localPackageFor();
        expect(local?.name).toBe('pw-booty-strap');
        expect(local?.tarball).toBe(
            `pw-booty-strap-${String(Reflect.get(Object(manifest), 'version'))}.tgz`,
        );
    });
});

describe('settings printed for an existing project', () => {
    test('keeps subpaths in the base URL and explains relative navigation', () => {
        expect(siteAddressLines('https://shop.test/store/')).toEqual([
            "    // Open pages below this address with './login'. '/login' starts at the domain.",
            "    baseURL: 'https://shop.test/store/',",
        ]);
        expect(siteAddressLines('https://shop.test')).toEqual([
            "    baseURL: 'https://shop.test',",
        ]);
    });

    test('only overrides default locations when the tests use another folder', () => {
        expect(identitiesLines('tests')).toEqual([]);
        const lines = apiConfigLines('tests with spaces', true).join('\n');
        expect(lines).toContain("output: 'tests with spaces/api'");
        expect(lines).toContain("identities: 'tests with spaces/auth/identities.ts'");
        expect(uiConfigLines(resolveOptions({ targetDir: 'demo' }))).toEqual([]);
    });
});
