import { defineConfig as playwrightDefineConfig, type Project } from '@playwright/test';
import { describe, expect, test } from 'bun:test';
import { defineConfig } from './define-config.ts';
import { join, resolve } from 'node:path';
import {
    CLEAN_UP_ENV,
    ignoredUiLinks,
    lighthouseSettings,
    API_SETTINGS_KEY,
    PAGE_READING_ENV,
    smallScreenWidth,
    uiWord,
    UI_SETTINGS_KEY,
} from './lib/settings/index.ts';
import { TAGS, withTag } from './tags.ts';

interface IShopOptions {
    readonly currency: string;
}

describe('defineConfig', () => {
    test("gives Playwright its own settings and keeps this package's out of sight", () => {
        const playwright = { testDir: './tests', use: { baseURL: 'https://shop.test' } };
        const api = { shop: { schema: 'shop.yaml' } };
        const apiOptions = { output: 'tests/clients' };

        const config = defineConfig({ ...playwright, api, apiOptions });

        // The symbol cannot be listed, so everything else must be what Playwright itself returns.
        expect(Object.entries(config)).toEqual(Object.entries(playwrightDefineConfig(playwright)));
        expect(Reflect.get(config, API_SETTINGS_KEY)).toEqual({ api, apiOptions });
    });

    test('merges further configs as Playwright does', () => {
        const config = defineConfig(
            { testDir: './tests', use: { locale: 'en-GB' }, api: { shop: {} } },
            { use: { baseURL: 'https://shop.test' } },
        );

        expect(config.use).toEqual({ locale: 'en-GB', baseURL: 'https://shop.test' });
        expect(Reflect.get(config, API_SETTINGS_KEY)).toEqual({ api: { shop: {} } });
    });

    describe('building on another config', () => {
        const api = { shop: { schema: 'shop.yaml' } };
        const apiOptions = { output: 'tests/clients' };
        const ui = { pages: 'pages.ts' };
        const base = defineConfig({ api, apiOptions, ui, retries: 1 });

        test.each([
            ['an argument', defineConfig(base, { retries: 2 })],
            ['a later argument', defineConfig({ retries: 1 }, base, { retries: 2 })],
            ['a spread', defineConfig({ ...base, retries: 2 })],
            ["Playwright's own function", playwrightDefineConfig(base, { retries: 2 })],
        ])('keeps the settings of the base, given as %s', (_form, config) => {
            expect(config.retries).toBe(2);
            expect(Reflect.get(config, API_SETTINGS_KEY)).toEqual({ api, apiOptions });
            expect(Reflect.get(config, UI_SETTINGS_KEY)).toEqual(ui);
        });

        test('replaces only what the new config sets, and leaves the base as it was', () => {
            const other = { delivery: { schema: 'delivery.yaml' } };

            for (const config of [
                defineConfig({ ...base, api: other }),
                defineConfig(base, defineConfig({ api: other })),
            ]) {
                expect(Reflect.get(config, API_SETTINGS_KEY)).toEqual({ api: other, apiOptions });
                expect(Reflect.get(config, UI_SETTINGS_KEY)).toEqual(ui);
            }
            expect(Reflect.get(base, API_SETTINGS_KEY)).toEqual({ api, apiOptions });
        });

        test('cleans up in the output folder of the base', () => {
            process.env[CLEAN_UP_ENV] = 'remove';
            try {
                const { testDir } = defineConfig({ ...base });
                expect(testDir).toBe(resolve('tests/clients'));
            } finally {
                Reflect.deleteProperty(process.env, CLEAN_UP_ENV);
            }
        });
    });

    test('runs only the clean-up file, once per address, when the command asks for it', () => {
        process.env[CLEAN_UP_ENV] = 'remove';
        try {
            const use = { baseURL: 'https://shop.test' };
            const config = defineConfig({
                testDir: './tests',
                fullyParallel: true,
                // Neither may keep the command from its one file.
                grepInvert: /delete/u,
                shard: { current: 2, total: 2 },
                projects: [
                    { name: 'setup', testMatch: 'setup.ts' },
                    { name: 'staging', use, dependencies: ['setup'] },
                    // The same data, so there is nothing more to delete.
                    { name: 'phone', use: { ...use, isMobile: true } },
                ],
                api: { shop: {} },
                apiOptions: { output: 'tests/clients', cleanUp: true },
            });
            const only = { testDir: resolve('tests/clients'), testMatch: 'clean-up.ts' };
            expect(config).toMatchObject({
                ...only,
                workers: 1,
                retries: 0,
                grepInvert: [],
                shard: null,
            });
            expect(config.projects).toHaveLength(2);
            expect(config.projects?.[1]).toMatchObject({ name: 'staging', use, ...only });
            expect(config.projects?.[1]).not.toHaveProperty('dependencies');
        } finally {
            Reflect.deleteProperty(process.env, CLEAN_UP_ENV);
        }
    });

    test("accepts a project's own options and rejects unknown settings", () => {
        defineConfig<IShopOptions>({ use: { currency: 'GBP' }, api: { shop: {} } });
        // @ts-expect-error -- `currency` is an option only of `IShopOptions`.
        defineConfig({ use: { currency: 'GBP' } });
        // @ts-expect-error -- the setting is `testDir`.
        defineConfig({ testdir: './tests' });
        // @ts-expect-error -- the setting is `schema`.
        defineConfig({ api: { shop: { shema: 'shop.yaml' } } });
        defineConfig({
            api: { shop: { cleanUp: false } },
            apiOptions: { cleanUp: { identity: 'admin' } },
        });
        // @ts-expect-error -- one API can only opt out.
        defineConfig({ api: { shop: { cleanUp: true } } });
        // @ts-expect-error -- not a filter mode.
        defineConfig({ api: { shop: {} }, apiOptions: { filter: 'remote' } });
    });
});

describe('the Lighthouse settings of the running tests', () => {
    const shared = { desktop: { performance: 70 } };

    test('are those of the config, or the defaults', () => {
        defineConfig({ ui: { lighthouse: shared } });
        expect(lighthouseSettings()).toEqual([shared]);

        defineConfig({});
        expect(lighthouseSettings()).toEqual([{}]);
    });

    test('are those of the projects that run these tests, which may have their own', () => {
        const own = { desktop: { performance: 90 } };

        defineConfig({
            ui: { lighthouse: shared },
            projects: [
                { name: 'chromium', grepInvert: withTag(TAGS.check.performance) },
                { name: 'staging', grep: withTag(TAGS.check.performance) },
                { name: 'live', use: { lighthouseOptions: own } },
            ],
        });

        expect(lighthouseSettings()).toEqual([shared, own]);
    });

    test('explains where to move shared scores from 0.5', () => {
        const load = () =>
            defineConfig({
                // @ts-expect-error -- shared scores must be moved into a device.
                use: { lighthouseOptions: { performance: 70 } },
            });
        expect(load).toThrow(
            'Move `use.lighthouseOptions.performance` under both `ui.lighthouse.desktop.performance` and `ui.lighthouse.mobile.performance`',
        );
    });
});

test('reads settings for generated UI checks from the running config', () => {
    defineConfig({});
    expect(smallScreenWidth()).toBe(320);
    expect(ignoredUiLinks()).toEqual([]);
    expect(uiWord('next', 'Next')).toBe('Next');

    const ui = {
        accessibility: { failOn: 'never' },
        smallScreens: { width: 375 },
        links: { ignore: ['/old/*'] },
        words: { next: 'Suivant', previous: /retour/iu },
    } as const;
    const config = defineConfig({ ui, use: { baseURL: 'http://localhost:3000' } });
    expect(config.use).toMatchObject({
        baseURL: 'http://localhost:3000',
        accessibilityOptions: ui.accessibility,
    });
    expect(smallScreenWidth()).toBe(375);
    expect(ignoredUiLinks()).toEqual(['/old/*']);
    expect(uiWord('next', 'Next')).toBe('Suivant');
    expect(uiWord('previous', 'Back')).toEqual(/retour/iu);
    expect(uiWord('last', /last/iu)).toEqual(/last/iu);
});

describe('reading page objects', () => {
    const allProjects = [
        { name: 'setup', testMatch: 'setup.ts' },
        { name: 'api', grep: withTag(TAGS.layer.api) },
        { name: 'chromium', grepInvert: withTag(TAGS.layer.api), dependencies: ['setup'] },
        { name: 'firefox' },
    ];

    /** The config that `generate-ui` would run. */
    const read = (projects: readonly Project[] | undefined, project?: string) => {
        const file = resolve('tests/generated/ui/read-pages.ts');
        process.env[PAGE_READING_ENV] = JSON.stringify({ file, results: '/results', project });
        try {
            return defineConfig({
                testDir: './tests',
                grep: /@smoke/u,
                shard: { current: 2, total: 2 },
                ...(projects === undefined ? {} : { projects: [...projects] }),
            });
        } finally {
            Reflect.deleteProperty(process.env, PAGE_READING_ENV);
        }
    };

    test('keeps `ui` out of sight', () => {
        const ui = { pages: 'pages.ts' };
        expect(Reflect.get(defineConfig({ ui }), UI_SETTINGS_KEY)).toEqual(ui);
        expect(defineConfig({ ui })).not.toHaveProperty('ui');
    });

    test('runs one file in the first project with UI tests, after what that needs', () => {
        const { projects, outputDir, shard } = read(allProjects);

        expect(projects?.map(({ name }) => name)).toEqual(['setup', 'chromium']);
        expect(projects?.[0]).toMatchObject({ testMatch: 'setup.ts' });
        expect(projects?.[1]).toMatchObject({
            testDir: resolve('tests/generated/ui'),
            testMatch: 'read-pages.ts',
            grepInvert: [],
        });
        expect(shard).toBeNull();
        // The results of the user's last test run must survive.
        expect(outputDir).toStartWith(join('/results'));
        expect(projects?.every((entry) => entry.outputDir === outputDir)).toBe(true);
    });

    test('runs what it needs once, with its teardown, and never opens pages in those', () => {
        const { projects } = read([
            { name: 'data', teardown: 'tidy' },
            { name: 'tidy' },
            { name: 'login', dependencies: ['data'] },
            { name: 'chromium', dependencies: ['login', 'data'] },
        ]);

        expect(projects?.map(({ name }) => name)).toEqual(['data', 'tidy', 'login', 'chromium']);
        expect(projects?.map(({ testMatch }) => testMatch)).toEqual([
            undefined,
            undefined,
            undefined,
            'read-pages.ts',
        ]);
    });

    test('takes the project that the command names, or a config without projects', () => {
        expect(read(allProjects, 'firefox').projects?.map(({ name }) => name)).toEqual(['firefox']);
        expect(read(undefined).projects).toHaveLength(1);
    });

    test('says what is wrong when there is no such project', () => {
        expect(() => read(allProjects, 'webkit')).toThrow('The config has no project "webkit".');
        expect(() => read(allProjects.slice(1, 2))).toThrow('Name one with --project.');
    });
});
