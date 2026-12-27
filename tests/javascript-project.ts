/**
 * JavaScript smoke test: packs the package, adds every layer to a project such as the one that
 * Playwright's own starter writes in JavaScript, then generates and runs tests for pages, specs
 * and a config that are all JavaScript, with `import` and with `require`.
 * Needs network access (npm install) and Chromium. Run: bun tests/javascript-project.ts
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    capture,
    packRepository,
    readPlaywrightVersion,
    run,
    shellCommand,
    startGuardRegistry,
    type TPlace,
} from './smoke.ts';
import { removeFolder } from '../src/lib/testing/remove-folder.ts';

/** How the files of a project import each other. */
type TSyntax = 'import' | 'require';

/** A JavaScript file, apart from how it imports and exports. */
interface IModule {
    /** The names to import, by module. */
    readonly imports: Readonly<Record<string, readonly string[]>>;
    readonly body: string;
    /** What it exports: names in braces, or one value. */
    readonly exported?: string;
}

/** Playwright compiles `import` in both kinds of package, and its starter uses it in both. */
const STYLES: readonly (readonly [type: string, syntax: TSyntax])[] = [
    ['commonjs', 'import'],
    ['commonjs', 'require'],
    ['module', 'import'],
];

const LAYERS = ['pom', 'api', 'auth'];

/** What the project holds before a layer is added, in the words of Playwright's own starter. */
const STARTER: Readonly<Record<string, string>> = {
    'playwright.config.js': `// @ts-check
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: './tests',
    reporter: 'list',
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
`,
    'tests/example.spec.js': `// @ts-check
import { test, expect } from '@playwright/test';

test('has a title', async ({ page }) => {
    await page.setContent('<title>Shop</title>');
    await expect(page).toHaveTitle('Shop');
});
`,
};

const PRODUCT = {
    type: 'object',
    required: ['id', 'name'],
    properties: { id: { type: 'integer' }, name: { type: 'string', minLength: 1 } },
};
const answer = (
    schema: unknown,
): { readonly description: string; readonly content: Readonly<Record<string, unknown>> } => ({
    description: 'OK',
    content: { 'application/json': { schema } },
});

const SHOP_SCHEMA = {
    openapi: '3.0.3',
    info: { title: 'Shop', version: '1' },
    paths: {
        '/products': {
            get: { responses: { '200': answer({ type: 'array', items: PRODUCT }) } },
            post: {
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['name'],
                                properties: { name: { type: 'string', minLength: 1 } },
                            },
                        },
                    },
                },
                responses: { '201': answer(PRODUCT), '400': { description: 'Invalid' } },
            },
        },
        '/products/{id}': {
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
            get: { responses: { '200': answer(PRODUCT), '404': { description: 'None' } } },
            delete: { responses: { '204': { description: 'Deleted' } } },
        },
    },
};

const SHOP_PAGE = `<!doctype html>
<html lang="en">
<title>Shop</title>
<main><h1>Shop</h1><ul></ul><button>Buy</button><p role="alert" hidden>Failed</p></main>
<script>
fetch('/api/products')
    .then((response) => (response.ok ? response.json() : Promise.reject(response)))
    .then((products) => {
        document.querySelector('ul').append(
            ...products.map(({ name }) => Object.assign(document.createElement('li'), { textContent: name })),
        );
    })
    .catch(() => { document.querySelector('p').hidden = false; });
</script>
</html>`;

/** The project's own files, once it uses every layer. */
const MODULES: Readonly<Record<string, IModule>> = {
    'playwright.config.js': {
        imports: {
            '@playwright/test': ['devices'],
            'pw-booty-strap': ['defineConfig', 'TAGS', 'withTag'],
        },
        body: `const once = withTag(TAGS.layer.api, TAGS.check.accessibility);
const config = defineConfig({
    testDir: './tests',
    reporter: 'list',
    use: { ...devices['Desktop Chrome'], baseURL: process.env['SHOP_URL'], trace: 'off' },
    ui: { pages: 'tests/pages/index.js', lighthouse: false },
    api: {
        shop: { schema: 'docs/api-schema/shop.json', baseUrl: \`\${process.env['SHOP_URL']}/api\` },
    },
    apiOptions: { identities: 'tests/auth/identities.js', cleanUp: true, generateTests: true },
    projects: [
        { name: 'once', grep: once },
        { name: 'chromium', grepInvert: once },
    ],
});`,
        exported: 'config',
    },
    'tests/auth/identities.js': {
        imports: { 'pw-booty-strap/auth': ['defineIdentities', 'staticToken'] },
        body: `const IDENTITIES = defineIdentities({ admin: { token: staticToken('example') } });`,
        exported: '{ IDENTITIES }',
    },
    'tests/pages/index.js': {
        imports: { 'pw-booty-strap/pom': ['BaseComponent', 'BasePage', 'button', 'definePage'] },
        body: `class ProductsPage extends definePage({
    path: '/',
    api: 'shop',
    endpoint: '/products',
    sections: { list: { buy: button('Buy'), error: (root) => root.getByRole('alert') } },
}) {}

class BuyButton extends BaseComponent {
    async press() {
        await this.root.click();
    }
}

class OfferPage extends BasePage {
    path = '/offer';
    buy = new BuyButton(this.page.getByRole('button', { name: 'Buy' }));
}

class PlainPage {
    /** @param {import('@playwright/test').Page} page */
    constructor(page) {
        this.page = page;
        this.heading = page.getByRole('heading', { name: 'Shop' });
    }

    async goto() {
        await this.page.goto('/plain');
    }
}`,
        exported: '{ ProductsPage, OfferPage, PlainPage }',
    },
    'tests/shop.spec.js': {
        imports: {
            './api/index.js': ['expect', 'test'],
            './pages/index.js': ['OfferPage', 'ProductsPage'],
        },
        body: `test('a new product is listed', async ({ web, page }) => {
    const products = web.create(ProductsPage);
    const mug = await products.api.post({ name: 'Mug' });
    await products.goto();
    await expect(page.getByText(mug.name).first()).toBeVisible();
});

test('a page class opens', async ({ web }) => {
    const offer = await web.open(OfferPage);
    await offer.buy.press();
});`,
    },
};

/** A test that uses the page object that `draft` wrote. */
const DRAFT_SPEC: IModule = {
    imports: { 'pw-booty-strap/pom': ['test'], './pages/StartPage.js': ['StartPage'] },
    body: `test('a drafted page object works', async ({ web }) => {
    const start = await web.open(StartPage);
    await start.main.title.expectText('Shop');
    await start.main.buy.click();
});`,
};

/** The generated files that show that every kind of page and the API got tests. */
const GENERATED = [
    'tests/generated/ui/ProductsPage.spec.ts',
    'tests/generated/ui/OfferPage.spec.ts',
    'tests/generated/ui/PlainPage.spec.ts',
    'tests/generated/api/shop/products/crud.spec.ts',
];

/** What an editor uses for JavaScript, with its checks on. Installed packages are left alone. */
const JSCONFIG = {
    compilerOptions: {
        checkJs: true,
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        maxNodeModuleJsDepth: 0,
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        types: ['node'],
    },
    include: ['playwright.config.js', 'tests'],
};

/** Writes a module with one syntax. */
function sourceOf({ imports, body, exported }: IModule, syntax: TSyntax): string {
    const usesImport = syntax === 'import';
    const heads = Object.entries(imports).map(([from, names]) =>
        usesImport
            ? `import { ${names.join(', ')} } from '${from}';`
            : `const { ${names.join(', ')} } = require('${from}');`,
    );
    const exporting = exported?.startsWith('{') === true ? 'export' : 'export default';
    const tail =
        exported === undefined
            ? []
            : [`${usesImport ? exporting : 'module.exports ='} ${exported};`];
    return `${[...heads, '', body, '', ...tail].join('\n')}\n`;
}

/** Starts a shop with one page at every address, and the API behind it. */
function startShop(): { readonly url: string; readonly stop: () => Promise<void> } {
    const products = new Map([[1, { id: 1, name: 'Kettle' }]]);
    let lastId = 1;
    const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        routes: {
            '/api/products': {
                GET: () => Response.json([...products.values()]),
                POST: async (request) => {
                    const { name } = (await request.json()) as { readonly name?: unknown };
                    if (typeof name !== 'string' || name === '') {
                        return Response.json({ message: 'A name is needed' }, { status: 400 });
                    }
                    lastId += 1;
                    const product = { id: lastId, name };
                    products.set(product.id, product);
                    return Response.json(product, { status: 201 });
                },
            },
            '/api/products/:id': {
                GET: ({ params }) => {
                    const product = products.get(Number(params.id));
                    return product === undefined
                        ? new Response(null, { status: 404 })
                        : Response.json(product);
                },
                DELETE: ({ params }) =>
                    new Response(null, { status: products.delete(Number(params.id)) ? 204 : 404 }),
            },
        },
        fetch: () => new Response(SHOP_PAGE, { headers: { 'content-type': 'text/html' } }),
    });
    return {
        url: `http://127.0.0.1:${String(server.port)}`,
        stop: async () => server.stop(true),
    };
}

/** Writes files into a project, with the folders that they need. */
async function writeAll(folder: string, files: Readonly<Record<string, string>>): Promise<void> {
    for (const [file, content] of Object.entries(files)) {
        const target = path.join(folder, file);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, content);
    }
}

/** Runs a command of the installed package, prints what it said, and returns it. */
async function toolkit(place: TPlace, ...args: string[]): Promise<string> {
    const printed = await capture(place, 'npx', '-y', 'pw-booty-strap', ...args);
    process.stdout.write(`\n$ pw-booty-strap ${args.join(' ')}\n${printed}\n`);
    return printed;
}

/** Adds every layer to the starter as a user does, then runs its tests with its config unchanged. */
async function addLayers(project: string, place: TPlace): Promise<void> {
    await writeAll(project, STARTER);
    for (const layer of LAYERS) {
        // The first layer is installed with the printed command, and the others by `add` itself.
        const flags = layer === LAYERS[0] ? [] : ['--install'];
        const printed = await toolkit(place, 'add', layer, '-p', 'npm', ...flags);
        const install = printed.split('\n').find((line) => line.startsWith('  npm install '));
        if (install !== undefined) {
            await run(place, ...shellCommand(install.trim()));
        }
    }
    await run(place, 'npx', 'playwright', 'test');
}

/** Generates and runs tests for a project whose own files are all JavaScript of one style. */
async function checkStyle(
    project: string,
    place: TPlace,
    [type, syntax]: (typeof STYLES)[number],
): Promise<void> {
    process.stdout.write(`\nJavaScript with \`${syntax}\` in a "${type}" package\n`);
    await removeFolder(path.join(project, 'tests'));
    await writeAll(
        project,
        Object.fromEntries(
            Object.entries(MODULES).map(([file, module]) => [file, sourceOf(module, syntax)]),
        ),
    );
    await run(place, 'npm', 'pkg', 'set', `type=${type}`);

    await toolkit(place, 'generate');
    const missing = GENERATED.filter((file) => !existsSync(path.join(project, file)));
    if (missing.length > 0) {
        throw new Error(`Not generated: ${missing.join(', ')}`);
    }
    await run(place, 'npx', 'playwright', 'test');
    if (!(await toolkit(place, 'generate-ui')).includes('Everything is up to date.')) {
        throw new Error('Generating UI tests again changed something.');
    }
    await toolkit(place, 'draft', '/start');
    await writeAll(project, { 'tests/start.spec.js': sourceOf(DRAFT_SPEC, syntax) });
    await run(place, 'npx', 'playwright', 'test', 'start.spec.js');

    // Run through Node, because the project does not need TypeScript itself.
    const tsc = path.join(REPO_DIR, 'node_modules', 'typescript', 'bin', 'tsc');
    await run(place, 'node', tsc, '-p', 'jsconfig.json');
}

const REPO_DIR = path.resolve(import.meta.dir, '..');
const WORK_DIR = await mkdtemp(path.join(tmpdir(), 'pw bootstrap javascript-'));
const SHOP = startShop();
try {
    await run(REPO_DIR, 'bun', 'run', 'build');
    const registry = startGuardRegistry(
        await packRepository(REPO_DIR, path.join(WORK_DIR, 'pack')),
    );
    try {
        const project = path.join(WORK_DIR, 'javascript project');
        await writeAll(project, {
            'package.json': JSON.stringify({
                name: 'javascript-project',
                private: true,
                type: 'commonjs',
                devDependencies: { '@playwright/test': await readPlaywrightVersion(REPO_DIR) },
            }),
            'jsconfig.json': JSON.stringify(JSCONFIG),
            'docs/api-schema/shop.json': JSON.stringify(SHOP_SCHEMA),
        });
        // A separate cache, so that npx finds this archive and not an earlier one.
        const env = {
            ...registry.env,
            npm_config_cache: path.join(WORK_DIR, 'npm cache'),
            SHOP_URL: SHOP.url,
        };
        const place = { cwd: project, env };
        await addLayers(project, place);
        for (const style of STYLES) {
            await checkStyle(project, place, style);
        }
    } finally {
        await registry.stop();
    }
    process.stdout.write('\nJavaScript project passed\n');
} finally {
    await SHOP.stop();
    await removeFolder(WORK_DIR);
}
