/**
 * Consumer smoke test: build, pack the package, install the tarball into a clean project,
 * then check that it imports under Node ESM and type-checks against its shipped `.d.ts` files.
 * Local only: nothing is published or uploaded. Run: bun tests/consumer-import.ts
 */
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    attempt,
    capture,
    nextSteps,
    packRepository,
    readPlaywrightVersion,
    run,
    shellCommand,
    startGuardRegistry,
} from './smoke.ts';
import { followQuickStart } from './quick-start.ts';
import { COMPONENT_SAMPLES, PAGE_OBJECT_LIBRARY } from './page-object-library.ts';
import { GENERATOR_PACKAGES } from '../src/scaffold/templates.ts';
import { removeFolder } from '../src/lib/testing/remove-folder.ts';

const IMPORT_CHECK = `import assert from "node:assert/strict";
import * as root from "pw-booty-strap";

assert.deepEqual(Object.keys(root).sort(), ["TAGS", "defineConfig", "defineEnv", "defineTags", "withTag"]);
const config = root.defineConfig({ testDir: "./tests", api: { users: {} } });
assert.equal(config.testDir, "./tests");
assert.ok(!("api" in config), "Playwright was given api");
console.log("import check passed");
`;

const TYPE_CHECK = `import {
    defineConfig,
    defineEnv,
    defineTags,
    withTag,
    type IApiEntryConfig,
    type IApiOptions,
    type IApiSettings,
    type IResourceOverride,
    type ISchemaSource,
    type TSchemaSetting,
} from "pw-booty-strap";

const override: IResourceOverride = { resource: "User", operation: "update" };
const users: IApiEntryConfig = { schema: "users.yaml", resources: { "POST /users/{id}": override } };
const source: ISchemaSource = { url: "https://example.com/openapi.json", identity: "admin" };
const schema: TSchemaSetting = source;
const apiOptions: IApiOptions = { output: "tests/clients" };
const settings: IApiSettings = { api: { users, orders: { schema } }, apiOptions };

const TAGS = defineTags({ checkout: "@checkout" });
const env = defineEnv({ BASE_URL: "http://localhost", BROWSERS: { default: ["chromium"], mobile: ["iPhone 15"] } }, { file: false });
// @ts-expect-error The environment exposes only the keys in its defaults.
env.BASE_ULR;
// @ts-expect-error An unknown Playwright device cannot silently select desktop Chromium.
defineEnv({ BROWSERS: ["iPhnoe 15"] });
// @ts-expect-error Named browser lists require a default.
defineEnv({ BROWSERS: { mobile: ["iPhone 15"] } });

export default defineConfig({
    testDir: "./tests",
    use: { baseURL: env.BASE_URL },
    browsers: env.BROWSERS,
    projects: [{ name: "checkout", grep: withTag(TAGS.checkout, TAGS.run.smoke) }],
    ui: { pages: "tests/pages/index.ts", accessibility: { failOn: "critical" }, lighthouse: { desktop: { performance: 70, seo: false } } },
    ...settings,
});
`;

const POM_IMPORT_CHECK = `import assert from "node:assert/strict";
import * as pom from "pw-booty-strap/pom";

for (const name of ["BaseComponent", "BaseLocator", "BasePage", "WebFixture", "test", "expect"]) {
    assert.equal(typeof pom[name], "function", \`missing export: \${name}\`);
}
console.log("pom import check passed");
`;

/** Every component must have a sample in the page-object library. The base classes need none. */
const POM_SAMPLE_CHECK = `import assert from "node:assert/strict";
import * as pom from "pw-booty-strap/pom";

const components = Object.entries(pom)
    .filter(([name, value]) => !/^(Base|Openable|Expandable)/.test(name) && value.prototype instanceof pom.BaseComponent)
    .map(([name]) => name);
assert.deepEqual(components.sort(), ${JSON.stringify(Object.keys(COMPONENT_SAMPLES).sort())});
console.log("every component has a sample");
`;

const POM_TYPE_CHECK = `import type { Page } from "@playwright/test";
import {
    BaseComponent,
    BaseLocator,
    BasePage,
    test,
    type IBaseFixtureOptions,
} from "pw-booty-strap/pom";

class Header extends BaseComponent {
    public readonly title: BaseLocator = new BaseLocator(this.root.getByRole("heading"));
}

class HomePage extends BasePage {
    public readonly path = "/";
    public readonly header = new Header(this.page.locator("header"));
}

export const open = (page: Page): Promise<HomePage> => new HomePage(page).goto();

export const OPTIONS: IBaseFixtureOptions = {
    apiUrl: "https://example.com/api",
    accessibilityOptions: { failOn: "critical" },
    lighthouseOptions: { desktop: { performance: 70, seo: false } },
};

test("fixtures are typed", async ({ web, http }) => {
    const home: HomePage = await web.open(HomePage);
    await home.header.title.expectVisible();
    await http.get("/health");
});
`;

const API_IMPORT_CHECK = `import assert from "node:assert/strict";
import * as api from "pw-booty-strap/api";

for (const name of ["createApiClient", "createApiTest", "tokenFor"]) {
    assert.equal(typeof api[name], "function", \`missing export: \${name}\`);
}
console.log("api import check passed");
`;

const API_TYPE_CHECK = `import { tokenFor, type TApiAuth } from "pw-booty-strap/api";

export const AUTH: TApiAuth<"bearerAuth"> = {
    bearerAuth: async ({ identity }) => (await tokenFor(identity, "users")) ?? "",
};
`;

/** Files of a project whose one config relies on what Playwright allows and Node alone does not. */
const GENERATING_PROJECT: Readonly<Record<string, string>> = {
    '.env.test': 'API_URL=http://127.0.0.1:3654\n',
    'env.ts': `import { defineEnv } from "pw-booty-strap";
export const { API_URL } = defineEnv({ API_URL: "http://127.0.0.1:3000" }, { file: ".env.test" });
`,
    'users.json': JSON.stringify({
        openapi: '3.0.3',
        info: { title: 'Users', version: '1' },
        paths: { '/users': { get: { responses: { '204': { description: 'None' } } } } },
    }),
    'playwright.config.ts': `import { defineConfig } from "pw-booty-strap";
import { API_URL } from "./env.js";

export default defineConfig({
    testDir: "./specs",
    api: { users: { schema: "users.json", baseUrl: API_URL } },
    use: { baseURL: API_URL },
});
`,
    'specs/api.spec.ts': `import { expect, test } from "../tests/api/index.js";

test("has the generated client", ({ api, baseURL }) => {
    expect(typeof api.users.endpoint).toBe("function");
    expect(baseURL).toBe("http://127.0.0.1:3654");
});
`,
};

const AUTH_IMPORT_CHECK = `import assert from "node:assert/strict";
import * as auth from "pw-booty-strap/auth";

for (const name of ["defineIdentities", "env", "staticToken", "withIdentities", "uiLogin"]) {
    assert.equal(typeof auth[name], "function", \`missing export: \${name}\`);
}
console.log("auth import check passed");
`;

const AUTH_TYPE_CHECK = `import { defineIdentities, staticToken, type IIdentities } from "pw-booty-strap/auth";

export const IDENTITIES: IIdentities<{ readonly a: { readonly token: ReturnType<typeof staticToken> } }> =
    defineIdentities({ a: { token: staticToken("t") } });
`;

const CONSUMER_TSCONFIG = {
    compilerOptions: {
        target: 'ES2023',
        lib: ['ES2023'],
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        types: [],
        strict: true,
        noEmit: true,
        skipLibCheck: true,
    },
    files: ['check.ts', 'pom-check.ts', 'api-check.ts', 'auth-check.ts'],
};

/** Settings of a package of page objects that other projects install. */
const LIBRARY_TSCONFIG = {
    compilerOptions: {
        ...CONSUMER_TSCONFIG.compilerOptions,
        noEmit: false,
        declaration: true,
        emitDeclarationOnly: true,
        outDir: 'library',
    },
    files: ['page-objects.ts'],
};

const REPO_DIR = path.resolve(import.meta.dir, '..');
/** The compilers that `docs/stability.md` lists, by their folder in `node_modules`. */
const COMPILERS = ['typescript', 'typescript6'];
const PLAYWRIGHT_VERSION = await readPlaywrightVersion(REPO_DIR);
/** Finds the archive to test: the one named on the command line, or else a new one. */
async function archive(): Promise<string> {
    const [given] = process.argv.slice(2);
    if (given !== undefined) {
        return path.resolve(given);
    }
    await run(REPO_DIR, 'bun', 'run', 'build');
    return packRepository(REPO_DIR, path.join(WORK_DIR, 'pack'));
}

const WORK_DIR = await mkdtemp(path.join(tmpdir(), 'pw bootstrap consumer-'));
try {
    const tarball = await archive();

    const consumer = path.join(WORK_DIR, 'consumer project');
    await mkdir(consumer);
    await writeFile(
        path.join(consumer, 'package.json'),
        JSON.stringify({ name: 'consumer', private: true, type: 'module' }),
    );
    await run(
        consumer,
        'npm',
        'install',
        tarball,
        `@playwright/test@${PLAYWRIGHT_VERSION}`,
        'zod@^4',
        '--prefer-offline',
        '--no-audit',
        '--no-fund',
    );

    await writeFile(path.join(consumer, 'check.mjs'), IMPORT_CHECK);
    await run(consumer, 'node', 'check.mjs');

    await writeFile(path.join(consumer, 'pom-check.mjs'), POM_IMPORT_CHECK);
    await run(consumer, 'node', 'pom-check.mjs');

    await writeFile(path.join(consumer, 'pom-samples.mjs'), POM_SAMPLE_CHECK);
    await run(consumer, 'node', 'pom-samples.mjs');

    await writeFile(path.join(consumer, 'api-check.mjs'), API_IMPORT_CHECK);
    await run(consumer, 'node', 'api-check.mjs');

    await writeFile(path.join(consumer, 'auth-check.mjs'), AUTH_IMPORT_CHECK);
    await run(consumer, 'node', 'auth-check.mjs');

    // Everything above ran without the generator, so `generate-api` must say how to install it.
    const generation = await attempt(
        consumer,
        'npm',
        'exec',
        '--',
        'pw-booty-strap',
        'generate-api',
    );
    const installLine = generation.text
        .split('\n')
        .find((line) => line.startsWith('  npm install '));
    if (
        generation.code !== 2 ||
        installLine === undefined ||
        !GENERATOR_PACKAGES.every((name) => installLine.includes(`${name}@`))
    ) {
        throw new Error(
            `generate-api exited with ${generation.code}, not 2 and an install command:\n${generation.text}`,
        );
    }

    await writeFile(path.join(consumer, 'auth-check.ts'), AUTH_TYPE_CHECK);
    await writeFile(path.join(consumer, 'api-check.ts'), API_TYPE_CHECK);
    await writeFile(path.join(consumer, 'check.ts'), TYPE_CHECK);
    await writeFile(path.join(consumer, 'pom-check.ts'), POM_TYPE_CHECK);
    await writeFile(path.join(consumer, 'tsconfig.json'), JSON.stringify(CONSUMER_TSCONFIG));
    await writeFile(path.join(consumer, 'page-objects.ts'), PAGE_OBJECT_LIBRARY);
    await writeFile(path.join(consumer, 'library.json'), JSON.stringify(LIBRARY_TSCONFIG));
    for (const compiler of COMPILERS) {
        // Run through Node, because the `.bin` shims differ between operating systems.
        const tsc = path.join(REPO_DIR, 'node_modules', compiler, 'bin', 'tsc');
        await run(consumer, 'node', tsc, '-p', 'tsconfig.json');
        await run(consumer, 'node', tsc, '-p', 'library.json');
    }

    // With the generator installed, one config serves both commands in either kind of project.
    await run(consumer, ...shellCommand(installLine.trim()));
    await mkdir(path.join(consumer, 'specs'));
    for (const [file, content] of Object.entries(GENERATING_PROJECT)) {
        await writeFile(path.join(consumer, file), content);
    }
    for (const type of ['module', 'commonjs']) {
        await run(consumer, 'npm', 'pkg', 'set', `type=${type}`);
        await removeFolder(path.join(consumer, 'tests'));
        await run(consumer, 'npm', 'exec', '--', 'pw-booty-strap', 'generate-api');
        await run(consumer, 'npm', 'exec', '--', 'playwright', 'test');
    }

    // Exercise npm's installed bin, including the generated command shim on Windows.
    const printed = await capture(
        consumer,
        'npm',
        'exec',
        '--offline',
        '--',
        'pw-booty-strap',
        'starter',
        '--pom',
        '-p',
        'npm',
    );
    if (!printed.includes('npm install') || printed.includes('npm pack')) {
        throw new Error(`The installed CLI printed checkout steps:\n${printed}`);
    }

    // The package from a registry, as a user gets it once this archive is on npm.
    const registry = startGuardRegistry(tarball);
    try {
        // A separate cache, so that npx finds this archive and not an earlier one.
        const env = { ...registry.env, npm_config_cache: path.join(WORK_DIR, 'npm cache') };
        const readme = await readFile(path.join(REPO_DIR, 'README.md'), 'utf8');
        const guide = await readFile(path.join(REPO_DIR, 'docs', 'page-objects.md'), 'utf8');
        await followQuickStart(path.join(WORK_DIR, 'quick start'), env, readme, guide);

        // The steps that the command prints without `--install`.
        const user = { cwd: path.join(WORK_DIR, 'user'), env };
        await mkdir(user.cwd);
        const flags = ['--pom', '--api', '--auth'];
        const output = await capture(user, 'npx', '-y', 'pw-booty-strap', 'all layers', ...flags);
        await run(user, ...shellCommand(nextSteps(output)));
    } finally {
        await registry.stop();
    }

    process.stdout.write('\nconsumer import passed\n');
} finally {
    await removeFolder(WORK_DIR);
}
