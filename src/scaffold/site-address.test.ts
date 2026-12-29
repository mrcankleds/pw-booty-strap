// `--url` for new projects and for `add`.

import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { EXISTING, useExistingProject } from '../lib/testing/existing-project.ts';
import { OptionsError, resolveOptions } from './options.ts';
import { renderProject } from './templates.ts';

// Some tests start a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const SITE = 'https://staging.example.com';
const REPO = path.join(import.meta.dir, '..', '..');

const PROJECT = useExistingProject();
const { run, snapshot } = PROJECT;

/** Resolves an address as `--url` does. */
const addressOf = (url: string | undefined): string | undefined =>
    resolveOptions({ targetDir: 'x', url }).url;

/** Renders a new project's environment module. */
const envOf = async (flags: object): Promise<string> =>
    (await renderProject(resolveOptions({ targetDir: 'demo', ...flags }))).find(
        ({ path: file }) => file === 'env.ts',
    )?.content ?? '';

describe('the address of the site', () => {
    test.each([
        [SITE, SITE],
        [`${SITE}/`, SITE],
        ['http://localhost:3000', 'http://localhost:3000'],
        ['HTTP://LocalHost:80/', 'http://localhost'],
        // Without the final slash, './login' would replace `shop`.
        [`${SITE}/shop`, `${SITE}/shop/`],
        [`${SITE}/shop/`, `${SITE}/shop/`],
    ])('%s becomes %s', (typed, expected) => {
        expect(addressOf(typed)).toBe(expected);
    });

    test('is optional', () => {
        expect(addressOf(undefined)).toBeUndefined();
    });

    test.each([
        ['', 'complete address'],
        ['staging.example.com', 'complete address'],
        ['localhost:3000', 'complete address'],
        ['https:staging.example.com', 'complete address'],
        ['https://', 'complete address'],
        ['file:///tmp/index.html', 'complete address'],
        ['https://ada:hunter2@example.com', 'httpCredentials'],
        ['https://example.com/?token=hunter2', 'starts with ?'],
        ['https://example.com/#hunter2', 'starts with ?'],
    ])('%p is refused without repeating it', (typed, reason) => {
        let caught: unknown;
        try {
            addressOf(typed);
        } catch (error: unknown) {
            caught = error;
        }
        expect(caught).toBeInstanceOf(OptionsError);
        expect(String(caught)).toContain(reason);
        expect(String(caught)).not.toContain('hunter2');
    });
});

describe('a new environment module', () => {
    test.each([{}, { pom: true, api: true, auth: true }])('has the address: %o', async (flags) => {
        const without = await envOf(flags);
        expect(without).toContain("BASE_URL: 'http://localhost:3000'");
        expect(await envOf({ ...flags, url: SITE })).toBe(
            without.replace('http://localhost:3000', SITE),
        );
    });

    test('quotes an address with a path', async () => {
        expect(await envOf({ url: `${SITE}/it's` })).toContain(`BASE_URL: '${SITE}/it\\'s/'`);
    });
});

describe('add --url', () => {
    test('puts the address in a config that it creates', async () => {
        await rm(path.join(PROJECT.dir, 'playwright.config.js'));
        const { stdout, code } = await run('add', 'pom', '--url', SITE);
        expect(code).toBe(0);
        expect((await snapshot())['playwright.config.ts']).toContain('baseURL: ENV.BASE_URL');
        expect((await snapshot())['env.ts']).toContain(`BASE_URL: '${SITE}',`);
        expect(stdout).not.toContain('baseURL');
    });

    test.each([
        [['pom'], 'And to its `use`, in place of any baseURL there:'],
        [['api'], 'And to its `use`, in place of any baseURL there:'],
        [['auth'], 'In your Playwright config, add to its `use`, in place of any baseURL there:'],
        [['pom', 'api', 'auth'], 'And to its `use`, in place of any baseURL there:'],
    ])('prints one `use` for a config that exists: %p', async (layers, heading) => {
        const { stdout, code } = await run('add', ...layers, '--url', SITE);
        expect(code).toBe(0);
        expect((await snapshot())['playwright.config.js']).toBe(
            EXISTING['playwright.config.js'] ?? '',
        );
        expect(stdout).toContain(`${heading}\n    baseURL: '${SITE}',`);
        expect(stdout.split('baseURL: ')).toHaveLength(2);
        expect(stdout.split("trace: 'off'")).toHaveLength(layers.join() === 'pom' ? 1 : 2);
        // A second `use` in a config would replace the first.
        expect(stdout).not.toMatch(/^ {2}use:/mu);
    });

    test('prints lines that load as they are', async () => {
        const { stdout } = await run('add', 'pom', 'api', '--url', `${SITE}/shop`);
        const lines = stdout.split('\n');
        const start = lines.findIndex((line) => line.startsWith('And to its `use`')) + 1;
        const file = path.join(PROJECT.dir, 'printed.config.ts');
        await symlink(
            path.join(REPO, 'node_modules'),
            path.join(PROJECT.dir, 'node_modules'),
            'junction',
        );
        await writeFile(
            file,
            ['export default {', ...lines.slice(start, lines.indexOf('', start)), '};'].join('\n'),
        );
        const loaded = (await import(file)) as { default: object };
        expect(loaded.default).toMatchObject({
            baseURL: `${SITE}/shop/`,
            trace: 'off',
        });
    });

    test('refuses a wrong address before writing anything', async () => {
        const { stderr, code } = await run('add', 'pom', '--url', 'staging.example.com');
        expect(code).toBe(2);
        expect(stderr).toContain('complete address');
        expect(await snapshot()).toEqual({ ...EXISTING });
    });
});

describe('the main command with --url', () => {
    test('writes the address', async () => {
        const { code } = await run('new-tests', '--url', SITE);
        expect(code).toBe(0);
        const file = path.join('new-tests', 'env.ts');
        expect((await snapshot())[file]).toContain(`BASE_URL: '${SITE}',`);
    });

    test('refuses a wrong one, also with --dry-run', async () => {
        for (const extra of [[], ['--dry-run']]) {
            const { stderr, code } = await run('new-tests', '--url=localhost:3000', ...extra);
            expect(code).toBe(2);
            expect(stderr).toContain('complete address');
        }
        expect(await snapshot()).toEqual({ ...EXISTING });
    });
});
