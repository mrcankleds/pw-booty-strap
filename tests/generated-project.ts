/**
 * Generated-project smoke test: build, run the built CLI under Node, then follow the next steps
 * it prints word for word, against a registry without this package, and type-check the result. One
 * project is made with `--install`, which runs all of them but the last itself.
 * Needs network access (npm install + Chromium download). Run: bun run e2e
 *
 * `--shard=1/2` creates only the first of two shares of the projects, so CI can split them.
 */
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { attempt, run, scaffold, shellCommand, startGuardRegistry } from './smoke.ts';
import { removeFolder } from '../src/lib/testing/remove-folder.ts';

/** A spec, written into the generated project, that calls the generated client over HTTP. */
const API_SPEC = `import { createServer } from "node:http";
import { expect, test } from "./api/index.js";

const SERVER = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true }));
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, "127.0.0.1", resolve);
});
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === "string") throw new Error("No TCP port.");
test.use({ apiBaseUrls: { example: \`http://127.0.0.1:\${String(ADDRESS.port)}\` } });
test.afterAll(() => {
    SERVER.close();
});

test("the generated client is typed and validated", async ({ api }) => {
    const { data } = await api.example.getStatus();
    expect(data.ok).toBe(true);
});
`;

/** A dummy secret that the starter's default reporter and trace setting must not store or print. */
const CANARY = 'e2e-report-canary-secret';

/**
 * A spec whose request gets no response. Playwright puts that request's headers on a report step,
 * which is what makes an HTML report of it hold the secret. It passes only on its first retry,
 * which is when a trace would be recorded.
 */
const CANARY_SPEC = `import { createServer } from "node:http";
import { expect, test } from "@playwright/test";

test("a request without a response", async ({ request }, testInfo) => {
    const server = createServer((incoming) => {
        incoming.socket.destroy();
    });
    await new Promise<void>((resolve) => {
        server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("No TCP port.");
    const headers = { authorization: ["Bearer", process.env["E2E_CANARY"] ?? ""].join(" ") };
    const url = \`http://127.0.0.1:\${String(address.port)}/\`;
    await expect(request.get(url, { headers })).rejects.toThrow();
    server.close();
    expect(testInfo.retry).toBe(1);
});
`;

/** A minimal Swagger-free OpenAPI document, served by the URL-mode check. */
const REMOTE_SPEC = {
    openapi: '3.0.3',
    info: { title: 'Remote', version: '1.0.0' },
    servers: [{ url: 'http://127.0.0.1:3000' }],
    paths: {
        '/ping': {
            get: {
                operationId: 'ping',
                responses: {
                    '200': {
                        description: 'ok',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: { pong: { type: 'boolean' } },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
};

const API_PROJECT = 'api project';
const PAGE_PROJECT = 'pom project';
const LINT_PROJECT = 'combined project';

/**
 * Each flag alone, then together. Shards take turns down this list, so the slow `--api` project and
 * the next slowest ones are kept apart.
 */
const PROJECTS: readonly (readonly [string, readonly string[]])[] = [
    [API_PROJECT, ['--api']],
    [PAGE_PROJECT, ['--pom']],
    ['generated project', []],
    [LINT_PROJECT, ['--pom', '--api', '--auth', '--lint', '--ai', 'claude,codex', '--install']],
    ['auth project', ['--auth']],
];

/** Picks the items of a shard such as `1/2`, or all of them when none is given. */
function shardOf<T>(items: readonly T[], shard: string | undefined): readonly T[] {
    if (shard === undefined) {
        return items;
    }
    const [index = 0, total = 0] = /^\d+\/\d+$/u.test(shard) ? shard.split('/').map(Number) : [];
    if (index < 1 || index > total || total > items.length) {
        throw new Error(`--shard must be from 1/1 to ${items.length}/${items.length}: ${shard}`);
    }
    return items.filter((_item, position) => position % total === index - 1);
}

/** Checks that generating UI tests twice changes nothing, and what happens without axe. */
async function checkPageProject(pageProject: string): Promise<void> {
    const again = await attempt(pageProject, 'npx', 'pw-booty-strap', 'generate-ui');
    if (again.code !== 0 || !again.text.includes('Everything is up to date.')) {
        throw new Error(`Generating UI tests again changed something:\n${again.text}`);
    }
    await removeFolder(path.join(pageProject, 'node_modules', '@axe-core'));
    const withoutAxe = await attempt(pageProject, 'npx', 'playwright', 'test');
    const hint = 'npm install --save-dev @axe-core/playwright';
    if (withoutAxe.code === 0 || !withoutAxe.text.includes(hint)) {
        throw new Error(`Expected a hint to install axe:\n${withoutAxe.text}`);
    }
    if (!withoutAxe.text.includes('5 passed')) {
        throw new Error(`Only the accessibility test needs axe:\n${withoutAxe.text}`);
    }
}

/** A test with a missing `await`, which TypeScript accepts. */
const CARELESS_SPEC = `import { expect, test } from "@playwright/test";

test("careless", async ({ page }) => {
    await page.goto("about:blank");
    expect(page).toHaveTitle("");
});
`;

/** Checks that ESLint accepts every file of ours and finds a missing `await`. */
async function checkLint(lintProject: string): Promise<void> {
    await run(lintProject, 'npm', 'run', 'lint', '--', '--max-warnings', '0');
    await writeFile(path.join(lintProject, 'tests', 'careless.spec.ts'), CARELESS_SPEC);
    await run(lintProject, 'npm', 'run', 'typecheck');
    const careless = await attempt(lintProject, 'npm', 'run', 'lint');
    if (careless.code === 0 || !careless.text.includes('no-floating-promises')) {
        throw new Error(`ESLint missed a missing await:\n${careless.text}`);
    }
}

/** Calls the `--api` project's client, then checks that its reporting defaults keep no secrets. */
async function checkApiProject(apiProject: string): Promise<void> {
    await writeFile(path.join(apiProject, 'tests', 'api-status.spec.ts'), API_SPEC);
    await run(apiProject, 'npx', 'tsc', '--noEmit');
    await run(apiProject, 'npx', 'playwright', 'test');
    await run(apiProject, 'npx', 'pw-booty-strap', 'clean-up', '--dry-run');

    // Its defaults must not keep the secrets that Playwright records on report steps and in traces.
    // `CI` turns on retries.
    await writeFile(path.join(apiProject, 'tests', 'canary.spec.ts'), CANARY_SPEC);
    const canaryRun = await attempt(
        { cwd: apiProject, env: { CI: '1', E2E_CANARY: CANARY } },
        'npx',
        'playwright',
        'test',
        'tests/canary.spec.ts',
    );
    if (canaryRun.code !== 0 || canaryRun.text.includes(CANARY)) {
        throw new Error('The canary run failed, or the default reporter printed the secret.');
    }
    if ((await readdir(apiProject)).includes('playwright-report')) {
        throw new Error('An --api project wrote an HTML report by default.');
    }
    const results = path.join(apiProject, 'test-results');
    for (const entry of await readdir(results, { recursive: true, withFileTypes: true })) {
        if (entry.name === 'trace.zip') {
            throw new Error('An --api project recorded a trace on a CI retry by default.');
        }
        if (entry.isFile()) {
            const saved = await readFile(path.join(entry.parentPath, entry.name), 'utf8');
            if (saved.includes(CANARY)) {
                throw new Error(`The default reporting stored the secret in ${entry.name}.`);
            }
        }
    }
}

/** Turns `generateTests` on, then checks that the tests it writes compile and that Playwright finds them. */
async function checkGeneratedTests(apiProject: string): Promise<void> {
    const config = path.join(apiProject, 'playwright.config.ts');
    const before = await readFile(config, 'utf8');
    const after = before.replace(
        'apiOptions: { cleanUp: true }',
        'apiOptions: { cleanUp: true, generateTests: true }',
    );
    if (after === before) {
        throw new Error('The starter config has no apiOptions to enable generated tests on.');
    }
    await writeFile(config, after);
    await run(apiProject, 'npm', 'run', 'api:generate');
    await run(apiProject, 'npx', 'tsc', '--noEmit');
    // Playwright exits with 1 when it finds no tests there.
    await run(apiProject, 'npx', 'playwright', 'test', '--list', 'tests/generated/api/example');
}

/** URL mode: the snapshot is written, then --offline falls back to it with no server running. */
async function checkUrlMode(apiProject: string): Promise<void> {
    const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: () => Response.json(REMOTE_SPEC),
    });
    const remoteConfig = path.join(apiProject, 'remote.config.mjs');
    await writeFile(
        remoteConfig,
        `import { defineConfig } from "pw-booty-strap";
export default defineConfig({
    api: { remote: { schema: "http://127.0.0.1:${server.port}/openapi.json" } },
    apiOptions: { output: "tests/remote-api" },
});
`,
    );
    const snapshot = path.join(apiProject, 'docs', 'api-schema', 'snapshots', 'remote.json');
    await run(apiProject, 'npx', 'pw-booty-strap', 'generate-api', '--config', remoteConfig);
    const saved = JSON.parse(await readFile(snapshot, 'utf8')) as Record<string, unknown>;
    // The marker that tells a snapshot from a file of the user's.
    delete saved['x-pw-booty-strap-snapshot'];
    if (JSON.stringify(saved) !== JSON.stringify(REMOTE_SPEC)) {
        throw new Error('The URL-mode snapshot was not written.');
    }
    await server.stop(true);
    const offline = await attempt(
        apiProject,
        'npx',
        'pw-booty-strap',
        'generate-api',
        '--offline',
        '--config',
        remoteConfig,
    );
    if (offline.code !== 0) {
        throw new Error(`--offline failed:\n${offline.text}`);
    }
    const fallback = await attempt(
        apiProject,
        'npx',
        'pw-booty-strap',
        'generate-api',
        '--config',
        remoteConfig,
    );
    if (fallback.code !== 0 || !/snapshot/iu.test(fallback.text)) {
        throw new Error(`Expected a snapshot fallback warning:\n${fallback.text}`);
    }
}

const { values: OPTIONS } = parseArgs({ options: { shard: { type: 'string' } } });
const REPO_DIR = path.resolve(import.meta.dir, '..');
const WORK_DIR = await mkdtemp(path.join(tmpdir(), 'pw bootstrap e2e-'));
const REGISTRY = startGuardRegistry();
try {
    await run(REPO_DIR, 'bun', 'run', 'build');

    // The printed steps install, generate and run the tests.
    const selected = shardOf(PROJECTS, OPTIONS.shard);
    for (const [name, flags] of selected) {
        const dir = path.join(WORK_DIR, name);
        // Named, because `bun run` would otherwise be detected as the package manager.
        const place = { cwd: REPO_DIR, env: REGISTRY.env };
        const steps = await scaffold(place, dir, '--package-manager', 'npm', ...flags);
        if (flags.includes('--install') && steps.split('\n').length !== 2) {
            throw new Error(`--install left more than the tests:\n${steps}`);
        }
        await run(place, ...shellCommand(steps));
        await run(dir, 'npm', 'run', 'typecheck');
    }
    REGISTRY.assertUnused();

    if (selected.some(([name]) => name === PAGE_PROJECT)) {
        await checkPageProject(path.join(WORK_DIR, PAGE_PROJECT));
    }
    if (selected.some(([name]) => name === LINT_PROJECT)) {
        await checkLint(path.join(WORK_DIR, LINT_PROJECT));
    }
    if (selected.some(([name]) => name === API_PROJECT)) {
        const apiProject = path.join(WORK_DIR, API_PROJECT);
        await checkApiProject(apiProject);
        await checkGeneratedTests(apiProject);
        await checkUrlMode(apiProject);
    }
    process.stdout.write('\ne2e passed\n');
} finally {
    await REGISTRY.stop();
    await removeFolder(WORK_DIR);
}
