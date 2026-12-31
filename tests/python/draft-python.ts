/**
 * Python drafts smoke test: drafts page objects in an empty Python project, type-checks them with mypy
 * and uses them with Playwright for Python and pytest, also for a page behind a sign-in.
 * Needs the built package, Chromium, Chrome, and a Python with `requirements.txt` installed, which
 * `PYTHON` names when it is not `python3`.
 * Run: bun run build && bun tests/python/draft-python.ts
 */
import { cp, mkdir, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { attempt, run } from '../smoke.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

const REPO_DIR = path.resolve(import.meta.dir, '../..');
const COMMAND = path.join(REPO_DIR, 'dist', 'cli.js');
const PYTHON = process.env['PYTHON'] ?? 'python3';

/** The example sites, whose servers have fixed ports. */
const SITES = { shop: 'http://127.0.0.1:4173', delivery: 'http://127.0.0.1:4174' } as const;

/** Starts an example site, and waits until it answers. */
async function startSite(name: keyof typeof SITES): Promise<Bun.Subprocess> {
    const address = `${SITES[name]}/login`;
    const answers = async (): Promise<boolean> =>
        fetch(address).then(
            ({ ok }) => ok,
            () => false,
        );
    if (await answers()) {
        throw new Error(`Something runs at ${address} already. Stop it first.`);
    }
    const server = Bun.spawn(['node', path.join(REPO_DIR, `examples/server/${name}/server.ts`)], {
        stdout: 'ignore',
        stderr: 'inherit',
    });
    for (let tries = 0; tries < 100; tries += 1) {
        if (await answers()) {
            return server;
        }
        await Bun.sleep(100);
    }
    server.kill();
    throw new Error(`The ${name} site did not start.`);
}

// The space and the missing package.json are on purpose.
const PARENT = await mkdtemp(path.join(tmpdir(), 'pw-draft-python-'));
const PROJECT = path.join(PARENT, 'python project');
const TESTS = path.join(PROJECT, 'tests');
const SERVERS: Bun.Subprocess[] = [];

/** Drafts one page. */
async function draft(address: string, name: string, ...flags: readonly string[]): Promise<void> {
    const args = [
        COMMAND,
        'draft',
        address,
        '--name',
        name,
        '--language',
        'python',
        '--tests',
        ...flags,
    ];
    await run(PROJECT, 'node', ...args);
}

try {
    await mkdir(TESTS, { recursive: true });
    for (const script of ['sign_in.py', 'check_parts.py']) {
        await cp(path.join(import.meta.dir, script), path.join(TESTS, script));
    }
    for (const name of ['shop', 'delivery'] as const) {
        SERVERS.push(await startSite(name));
    }

    await draft('/login', 'LoginPage', '--base-url', SITES.shop);
    await draft(`${SITES.shop}/`, 'CataloguePage', '--browser', 'chrome');
    await draft('/login', 'CourierLoginPage', '--base-url', SITES.delivery);

    const closed = ['draft', '/', '--language', 'python', '--base-url', SITES.delivery];
    const { code, text } = await attempt(PROJECT, 'node', COMMAND, ...closed);
    if (code !== 1 || !text.includes('with --storage-state')) {
        throw new Error(`A page behind a sign-in was drafted without one:\n${text}`);
    }
    // The login that the drafted page object saves opens the page that needs it.
    await run(TESTS, PYTHON, 'sign_in.py', SITES.delivery);
    const login = ['--storage-state', 'tests/state.json'];
    await draft('/', 'ParcelsPage', '--base-url', SITES.delivery, ...login);

    await run(TESTS, PYTHON, '-m', 'mypy', '--strict', '--explicit-package-bases', '.');
    await run(TESTS, PYTHON, 'check_parts.py', SITES.shop, 'login_page', 'LoginPage');
    await run(TESTS, PYTHON, 'check_parts.py', SITES.shop, 'catalogue_page', 'CataloguePage');
    const parcels = ['parcels_page', 'ParcelsPage', 'state.json'];
    await run(TESTS, PYTHON, 'check_parts.py', SITES.delivery, ...parcels);

    // The tests that were written with them. The last page needs the saved login.
    const pytest = [PYTHON, '-m', 'pytest', '-q', '--browser-channel', 'chrome', '--base-url'];
    const shop = ['tests/test_login_page.py', 'tests/test_catalogue_page.py'];
    const delivery = ['tests/test_courier_login_page.py', 'tests/test_parcels_page.py'];
    await run(PROJECT, ...pytest, SITES.shop, ...shop);
    await run(PROJECT, ...pytest, SITES.delivery, ...delivery);

    const left = await readdir(PROJECT);
    if (left.some((name) => name !== 'tests' && !name.startsWith('.') && name !== 'test-results')) {
        throw new Error(`Other files are left: ${left.join(', ')}`);
    }
    const written = await readFile(path.join(TESTS, 'pages/login_page.py'), 'utf8');
    if (
        !written.includes('self.sign_in = page.get_by_role("button", name="Sign in", exact=True)')
    ) {
        throw new Error(`The draft of the sign-in page has no button:\n${written}`);
    }
    process.stdout.write('\nPython drafts smoke test passed.\n');
} finally {
    for (const server of SERVERS) {
        server.kill();
        await server.exited;
    }
    await removeFolder(PARENT);
}
