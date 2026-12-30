/**
 * Drafts smoke test: drafts a page object from every page of the example sites, in a copy of
 * `examples/`, then type-checks the drafts, has `generate-ui` write tests for them and runs those.
 * Needs the built package, the generated example clients and Chromium.
 * Run: bun run generate && bun tests/draft-examples.ts
 */
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { attempt, run } from './smoke.ts';
import { removeFolder } from '../src/lib/testing/remove-folder.ts';

const REPO_DIR = path.resolve(import.meta.dir, '..');
/** Inside the repository, so that `pw-booty-strap` is the built package. Git ignores it. */
const COPY = path.join(REPO_DIR, '.draft-examples');
const PAGES = path.join(COPY, 'tests', 'pages');

const COMMAND = path.join(REPO_DIR, 'dist', 'cli.js');
const PLAYWRIGHT = path.join(REPO_DIR, 'node_modules', '@playwright', 'test', 'cli.js');
const TYPESCRIPT = path.join(REPO_DIR, 'node_modules', 'typescript', 'bin', 'tsc');

/** The delivery site, as in `examples/env.ts`. */
const DELIVERY = process.env['DELIVERY_URL'] ?? 'http://127.0.0.1:4174';

/** Each page: its address, the name of its draft, a line that the draft must have, and more flags. */
const DRAFTS: readonly (readonly [string, string, string, ...string[]])[] = [
    ['/', 'DraftedCatalogue', 'basket: button(/^Basket/),'],
    ['/login', 'DraftedLogin', "password: textInput('Password'),"],
    ['/checkout', 'DraftedCheckout', "placeOrder: button('Place order'),"],
    [`${DELIVERY}/login`, 'DraftedCourierLogin', "pin: textInput('PIN'),"],
    [`${DELIVERY}/`, 'DraftedParcels', "postcode: 'Postcode',", '--identity', 'courier'],
];

/** Drafts one page. */
async function draft([address, name, line, ...flags]: (typeof DRAFTS)[number]): Promise<void> {
    const args = [COMMAND, 'draft', address, '--name', name, ...flags];
    const { code, text } = await attempt(COPY, 'node', ...args);
    if (code !== 0) {
        throw new Error(`"draft ${address}" did not work:\n${text}`);
    }
    const written = await readFile(path.join(PAGES, `${name}.ts`), 'utf8');
    if (!written.includes(line)) {
        throw new Error(`The draft of ${address} lacks "${line}":\n${written}`);
    }
}

/** Has the project find its page objects with a pattern, instead of in a file that lists them. */
async function usePattern(): Promise<void> {
    const config = path.join(COPY, 'playwright.config.ts');
    const text = await readFile(config, 'utf8');
    const changed = text.replace('tests/pages/index.ts', 'tests/pages/*.ts');
    if (changed === text) {
        throw new Error('The config of the examples does not name tests/pages/index.ts.');
    }
    await writeFile(config, changed);
    await rm(path.join(PAGES, 'index.ts'));
}

/** Drafts two pages at once, and lists the pages that one links to. */
async function draftSeveral(): Promise<void> {
    const several = await attempt(COPY, 'node', COMMAND, 'draft', '/', '/#/basket');
    if (several.code !== 0) {
        throw new Error(`Two pages were not drafted at once:\n${several.text}`);
    }
    const index = await readFile(path.join(PAGES, 'index.ts'), 'utf8');
    for (const name of ['HomePage', 'BasketPage', 'LoginPage']) {
        if (!index.includes(`export * from './${name}.js';`)) {
            throw new Error(`The generated index lacks ${name}:\n${index}`);
        }
    }
    const { code, text } = await attempt(COPY, 'node', COMMAND, 'draft', '--links', '/');
    if (code !== 0) {
        throw new Error(`The linked pages were not listed:\n${text}`);
    }
}

/** Checks that a page which belongs to somebody else gives no draft. */
async function refuseSignIn(): Promise<void> {
    const { code, text } = await attempt(COPY, 'node', COMMAND, 'draft', `${DELIVERY}/`);
    if (code !== 1 || !text.includes('sent the visitor to /login')) {
        throw new Error(`A page behind a sign-in was drafted without one:\n${text}`);
    }
}

await removeFolder(COPY);
try {
    await cp(path.join(REPO_DIR, 'examples'), COPY, {
        recursive: true,
        filter: (source) => !/[\\/](?:node_modules|test-results|\.auth)$/u.test(source),
    });
    await usePattern();
    // One after another, because each starts the example sites.
    for (const entry of DRAFTS) {
        await draft(entry);
    }
    await refuseSignIn();
    await draftSeveral();
    const pageData = path.join(PAGES, 'page-data.ts');
    const settings = await readFile(pageData, 'utf8');
    await writeFile(
        pageData,
        settings.replace(/^\};/mu, "    DraftedParcels: { identity: { ui: 'courier' } },\n};"),
    );
    await run(COPY, 'node', TYPESCRIPT, '-p', '.');
    await run(COPY, 'node', COMMAND, 'generate-ui');
    // Lighthouse says nothing about the drafts, and is slow.
    const chosen = ['--grep', 'Drafted', '--project', 'chromium', '--project', 'accessibility'];
    await run(COPY, 'node', PLAYWRIGHT, 'test', ...chosen);
    const files = (await readdir(path.join(COPY, 'tests'))).filter((name) =>
        name.endsWith('read-pages.ts'),
    );
    if (files.length > 0) {
        throw new Error(`Temporary files are left: ${files.join(', ')}`);
    }
    process.stdout.write('\nDrafts smoke test passed.\n');
} finally {
    await removeFolder(COPY);
}
