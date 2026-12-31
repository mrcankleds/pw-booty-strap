import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { renderWorkflow, type IWorkflowSettings } from './workflow.ts';

/** An npm project at the root of its repository, which only drives pages. */
const PLAIN: IWorkflowSettings = {
    packageManager: 'npm',
    isLaterYarn: false,
    pnpmVersion: undefined,
    folder: '.',
    installFolder: '.',
    lockfile: 'package-lock.json',
    browsers: ['chromium'],
    config: undefined,
    hasApis: false,
    report: 'playwright-report',
    url: 'https://staging.example.com',
};

/** A workflow as GitHub reads it, as far as the tests look at it. */
interface IWorkflow {
    readonly name: string;
    readonly on: Readonly<Record<string, unknown>>;
    readonly permissions: unknown;
    readonly jobs: {
        readonly test: {
            readonly defaults?: unknown;
            readonly steps: readonly Readonly<Record<string, unknown>>[];
        };
    };
}

/** Renders a workflow and reads it back as YAML. */
const read = (settings: Partial<IWorkflowSettings>): IWorkflow =>
    Bun.YAML.parse(renderWorkflow({ ...PLAIN, ...settings })) as IWorkflow;

/** Lists what a workflow does: the command of each step, or its action without the version. */
const stepsOf = ({ jobs }: IWorkflow): readonly string[] =>
    jobs.test.steps.map(({ run, uses }) => String(run ?? uses).replace(/@[\da-f]{40}$/u, ''));

/** Finds what a workflow gives an action. */
const inputsOf = ({ jobs }: IWorkflow, action: string): unknown =>
    jobs.test.steps.find(({ uses }) => String(uses).startsWith(action))?.['with'];

describe('renderWorkflow', () => {
    test('is what the guide shows', async () => {
        const guide = path.join(import.meta.dir, '../../../docs/ci-and-debugging.md');
        const text = (await readFile(guide, 'utf8')).replaceAll('\r\n', '\n');
        expect(text).toContain(`\`\`\`yaml\n${renderWorkflow(PLAIN)}\`\`\``);
    });

    test('runs the tests of an npm project and keeps the report', () => {
        const workflow = read({});
        expect(stepsOf(workflow)).toEqual([
            'actions/checkout',
            'actions/setup-node',
            'npm ci',
            'npx playwright install --with-deps chromium',
            'npx playwright test',
            'actions/upload-artifact',
        ]);
        expect(workflow.permissions).toEqual({ contents: 'read' });
        expect(Object.keys(workflow.on)).toEqual(['pull_request', 'push']);
        expect(inputsOf(workflow, 'actions/checkout')).toEqual({ 'persist-credentials': false });
        expect(inputsOf(workflow, 'actions/upload-artifact')).toMatchObject({
            path: 'playwright-report/',
        });
    });

    test('pins every action to a full commit hash', () => {
        for (const packageManager of ['npm', 'pnpm', 'bun'] as const) {
            const { jobs } = read({ packageManager });
            for (const { uses } of jobs.test.steps.filter((step) => 'uses' in step)) {
                expect(uses).toMatch(/^[\w-]+\/[\w-]+@[\da-f]{40}$/u);
            }
        }
    });

    test('installs pnpm before Node, which asks it for the cache', () => {
        const workflow = read({ packageManager: 'pnpm', pnpmVersion: '11' });
        expect(stepsOf(workflow).slice(1, 5)).toEqual([
            'pnpm/action-setup',
            'actions/setup-node',
            'pnpm install --frozen-lockfile',
            'pnpm exec playwright install --with-deps chromium',
        ]);
        expect(inputsOf(workflow, 'pnpm/action-setup')).toEqual({ version: 11 });
        expect(inputsOf(read({ packageManager: 'pnpm' }), 'pnpm/action-setup')).toBeUndefined();
    });

    test('knows the two kinds of Yarn', () => {
        expect(stepsOf(read({ packageManager: 'yarn' }))).toContain(
            'yarn install --frozen-lockfile',
        );
        const later = stepsOf(read({ packageManager: 'yarn', isLaterYarn: true }));
        expect(later.slice(1, 4)).toEqual([
            'corepack enable',
            'actions/setup-node',
            'yarn install --immutable',
        ]);
    });

    test('installs Bun beside Node', () => {
        expect(stepsOf(read({ packageManager: 'bun' })).slice(1, 5)).toEqual([
            'oven-sh/setup-bun',
            'actions/setup-node',
            'bun install --frozen-lockfile',
            'bunx playwright install --with-deps chromium',
        ]);
    });

    test('names every browser, or none to install all', () => {
        expect(stepsOf(read({ browsers: ['firefox', 'msedge'] }))).toContain(
            'npx playwright install --with-deps firefox msedge',
        );
        expect(stepsOf(read({ browsers: [] }))).toContain('npx playwright install --with-deps');
    });

    test('writes the API clients first, and names a config of another name', () => {
        const steps = stepsOf(read({ hasApis: true, config: 'e2e/my tests.config.ts' }));
        expect(steps).toContain(
            "npx pw-booty-strap generate-api --offline --config 'e2e/my tests.config.ts'",
        );
        expect(steps).toContain("npx playwright test --config 'e2e/my tests.config.ts'");
    });

    test('keeps no report when there is none to keep', () => {
        expect(stepsOf(read({ report: undefined }))).not.toContain('actions/upload-artifact');
    });

    test('works in a folder of a monorepo', () => {
        const nested = { folder: 'packages/e2e', installFolder: '.' };
        const workflow = read(nested);
        expect(workflow.name).toBe('End-to-end tests of packages/e2e');
        expect(workflow.jobs.test.defaults).toEqual({
            run: { 'working-directory': 'packages/e2e' },
        });
        expect(workflow.jobs.test.steps.find(({ run }) => run === 'npm ci')).toMatchObject({
            'working-directory': '.',
        });
    });

    test('finds the lockfile and package.json below the root', () => {
        const nested = { folder: 'my app: e2e', installFolder: 'my app: e2e' };
        expect(inputsOf(read(nested), 'actions/setup-node')).toMatchObject({
            'cache-dependency-path': 'my app: e2e/package-lock.json',
        });
        expect(inputsOf(read({ ...nested, packageManager: 'pnpm' }), 'pnpm/action-setup')).toEqual({
            package_json_file: 'my app: e2e/package.json',
        });
        expect(inputsOf(read({ ...nested, packageManager: 'bun' }), 'oven-sh/setup-bun')).toEqual({
            'bun-version-file': 'my app: e2e/package.json',
        });
    });
});
