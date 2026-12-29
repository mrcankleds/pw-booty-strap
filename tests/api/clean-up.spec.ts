import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import { childEnvironment } from '../child-environment.ts';
import { CLEAN_UP_ENV } from '../../src/lib/settings/index.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

/** The page of the server. Its buttons call the API. */
const PAGE = `<!doctype html><output></output><script>
const save = () => fetch(API + '/members', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Page', role: 'reader' }) });
const show = (text) => { document.querySelector('output').textContent = text; };
</script>
<button onclick="save().then(({ status }) => show(status), () => show('failed'))">Save</button>
<button onclick="save().then(() => { location.href = '/next'; })">Save and leave</button>`;

/** A process id that no system gives out. */
const NO_PROCESS = 2 ** 30;

/** What a finished run looked like from outside. */
interface IRun {
    readonly code: number | null;
    readonly output: string;
}

/** Answers a request with JSON. */
type TSend = (status: number, body?: unknown) => void;

/** A server with the team API, and a folder to run the cases in. */
class Site {
    /** The members and notes that exist, by path. */
    public readonly items = new Set<string>();
    /** Every `DELETE`, as its path and token. */
    public readonly deleted: string[] = [];
    /** The `Cookie` header of every `DELETE`. */
    public readonly cookies: (string | undefined)[] = [];
    /** The `x-tenant` header of every `DELETE`. */
    public readonly tenants: (string | string[] | undefined)[] = [];
    /** What is wrong with every `DELETE`, if anything. */
    public fault:
        | 'fails'
        | 'never answers'
        | 'redirects to the list'
        | 'redirects to a page'
        | undefined;
    public url = '';
    readonly #server: Server;

    private constructor(public readonly folder: string) {
        this.#server = createServer((request, response) => {
            this.#answer(request, response).catch(() => response.destroy());
        });
    }

    public static async start(): Promise<Site> {
        const site = new Site(await mkdtemp(join(tmpdir(), 'pb-clean-up-')));
        await site.listen(0);
        return site;
    }

    public async listen(port: number): Promise<void> {
        this.#server.listen(port, '0.0.0.0');
        await once(this.#server, 'listening');
        const address = this.#server.address();
        this.url = `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
    }

    public async stop(): Promise<void> {
        this.#server.closeAllConnections();
        if (this.#server.listening) {
            this.#server.close();
            await once(this.#server, 'close');
        }
        // Windows keeps the files of a killed process locked for a moment.
        await removeFolder(this.folder);
    }

    /** The log files that clean-up has left. */
    public async logs(): Promise<string[]> {
        const paths = await this.#logPaths();
        return Promise.all(paths.map(async (path) => readFile(path, 'utf8')));
    }

    /** Starts the cases whose title matches. */
    public start(title: string, env: Record<string, string> = {}): ChildProcess {
        const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
        const config = join(import.meta.dirname, 'clean-up.config.ts');
        return spawn(process.execPath, [cli, 'test', '-c', config, '-g', title], {
            cwd: this.folder,
            // A group of its own, so that a test can kill the workers too.
            detached: true,
            env: childEnvironment({
                CLEAN_UP_URL: this.url,
                CLEAN_UP_OUTPUT: join(this.folder, 'results'),
                ...env,
            }),
        });
    }

    /** Runs the cases whose title matches, to their end. */
    public async run(title: string, env?: Record<string, string>): Promise<IRun> {
        return ended(this.start(title, env));
    }

    /**
     * Runs cases when every earlier run has ended. Windows can give the process id of an ended run to
     * a new process at once. Clean-up then takes that run to be still going, and leaves its items.
     */
    public async runAfterwards(title: string, env?: Record<string, string>): Promise<IRun> {
        if (process.platform === 'win32') {
            for (const path of await this.#logPaths()) {
                const text = await readFile(path, 'utf8');
                await writeFile(path, text.replace(/"pid":\d+/u, `"pid":${String(NO_PROCESS)}`));
            }
        }
        return this.run(title, env);
    }

    async #logPaths(): Promise<string[]> {
        const folder = join(this.folder, 'playwright/.clean-up/records');
        const names = await readdir(folder).catch(() => []);
        return names.map((name) => join(folder, name));
    }

    async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
        const chunks: Buffer[] = [];
        for await (const chunk of request) {
            chunks.push(chunk as Buffer);
        }
        const { method = '', headers } = request;
        const path = request.url ?? '/';
        const send: TSend = (status, body) => {
            response.writeHead(status, {
                'content-type': 'application/json',
                'access-control-allow-origin': '*',
                'access-control-allow-headers': '*',
            });
            response.end(body === undefined ? undefined : JSON.stringify(body));
        };
        if (method === 'OPTIONS') {
            send(204);
        } else if (path === '/stop') {
            send(204);
            this.#server.close();
            setImmediate(() => {
                this.#server.closeAllConnections();
            });
        } else if (method === 'POST') {
            this.#create(path, Buffer.concat(chunks).toString(), send);
        } else if (method === 'DELETE') {
            this.cookies.push(headers.cookie);
            this.tenants.push(headers['x-tenant']);
            this.#delete(path, headers.authorization, response, send);
        } else if (path.startsWith('/members')) {
            this.#read(path, send);
        } else {
            response.writeHead(200, { 'content-type': 'text/html' });
            response.end(PAGE.replace('API +', `'${this.url}' +`));
        }
    }

    #delete(
        path: string,
        authorization: string | undefined,
        response: ServerResponse,
        send: TSend,
    ): void {
        if (this.fault === undefined) {
            send(this.#remove(path, authorization?.replace('Bearer SECRET-', '')));
        } else {
            this.#fail(path, response);
        }
    }

    /** Answers a `DELETE` in a way that deletes nothing, except that of the whole list. */
    #fail(path: string, response: ServerResponse): void {
        this.deleted.push(path);
        if (path === '/members') {
            this.items.clear();
            response.writeHead(204).end();
        } else if (this.fault === 'fails') {
            response.writeHead(500).end();
        } else if (this.fault !== 'never answers') {
            const isList = this.fault === 'redirects to the list';
            response.writeHead(isList ? 307 : 303, { location: isList ? '/members' : '/login' });
            response.end();
        }
    }

    #read(path: string, send: TSend): void {
        if (path === '/members') {
            send(200, { members: [], total: this.items.size });
        } else {
            send(this.items.has(path) ? 200 : 404, member(path.split('/')[2] ?? ''));
        }
    }

    /** Deletes an item, which only the admin may do to a member. Returns the status. */
    #remove(path: string, token = 'nobody'): number {
        this.deleted.push(`${path} ${token}`);
        if (token !== 'ADMIN' && !path.includes('/notes/')) {
            return 403;
        }
        return this.items.delete(path) ? 204 : 404;
    }

    #create(path: string, body: string, send: TSend): void {
        const { role, text } = JSON.parse(body) as { role?: string; text?: string };
        if (role === undefined && text === undefined) {
            send(422, {});
        } else if (text === undefined) {
            const uuid = randomUUID();
            this.items.add(`${path}/${uuid}`);
            send(201, member(uuid));
        } else {
            this.items.add(`${path}/5`);
            send(201, { id: 5, text });
        }
    }
}

function member(uuid: string): object {
    return { uuid, name: 'x', role: 'reader', tags: [], address: { city: 'a', country: 'b' } };
}

/** Waits until a run prints something. */
async function printed(run: ChildProcess, text: string): Promise<void> {
    await new Promise<void>((done, fail) => {
        run.stdout?.on('data', (chunk: Buffer) => {
            if (chunk.toString().includes(text)) {
                done();
            }
        });
        run.once('exit', () => {
            fail(new Error(`The run ended before it printed ${text}.`));
        });
    });
}

/** Kills a run and its workers at once, so that none of them can clean up. */
function killWithWorkers({ pid }: ChildProcess): void {
    if (pid === undefined) {
        throw new Error('The run did not start.');
    }
    if (process.platform === 'win32') {
        // Windows has no process groups to send a signal to.
        execFileSync('taskkill', ['/pid', String(pid), '/T', '/F']);
    } else {
        // eslint-disable-next-line no-restricted-syntax -- the one place that does, never on Windows
        process.kill(-pid, 'SIGKILL');
    }
}

/** Waits until a run ends. */
async function ended(run: ChildProcess): Promise<IRun> {
    let output = '';
    run.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
    run.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
    await once(run, 'close');
    return { code: run.exitCode, output };
}

const test = base.extend<{ site: Site }>({
    site: async ({}, use) => {
        const site = await Site.start();
        await use(site);
        await site.stop();
    },
});
test.describe.configure({ mode: 'parallel', timeout: 45_000 });

test('deletes what the clients create, newest first, as whoever created it', async ({ site }) => {
    const { code, output } = await site.run('clients', { CLEAN_UP_AS: 'admin' });

    expect(output).toContain('1 passed');
    expect(code).toBe(0);
    expect([...site.items]).toEqual([]);
    // The test deletes one member itself; the note goes before the member that it belongs to.
    expect(site.deleted).toHaveLength(5);
    expect(site.deleted.at(-2)).toContain('/notes/5');
    expect(await site.logs()).toEqual([]);
});

test('records nothing for a refused request', async ({ site }) => {
    expect((await site.run('nothing created')).output).toContain('1 passed');
    expect(site.deleted).toEqual([]);
    expect(await site.logs()).toEqual([]);
});

for (const title of ['fails', 'times out']) {
    test(`deletes after a test that ${title}`, async ({ site }) => {
        expect((await site.run(title)).code).toBe(1);
        expect(site.deleted).toHaveLength(1);
        expect([...site.items]).toEqual([]);
    });
}

test('deletes when the run is interrupted', async ({ site }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- not possible on Windows, runs elsewhere
    test.skip(process.platform === 'win32', 'Windows cannot send Ctrl+C to another process.');
    const run = site.start('never ends');
    const end = ended(run);
    await printed(run, 'CREATED');
    run.kill('SIGINT');
    await end;

    expect([...site.items]).toEqual([]);
    expect(await site.logs()).toEqual([]);
});

test('the next run deletes what a killed run left, but not what a running one uses', async ({
    site,
}) => {
    const run = site.start('never ends');
    const end = ended(run);
    await printed(run, 'CREATED');

    expect((await site.run('next run')).output).toContain('LISTED 1');
    expect(site.deleted).toEqual([]);

    killWithWorkers(run);
    await end;
    const [log = ''] = await site.logs();
    expect(log).toContain('"endpoint":"/members"');
    expect(log).toContain('"identity":"admin"');
    expect(log).not.toContain('SECRET');

    expect((await site.runAfterwards('next run')).output).toContain('LISTED 0');
    expect([...site.items]).toEqual([]);
    expect(await site.logs()).toEqual([]);
});

test('keeps a record from another address, and sends nothing there', async ({ site }) => {
    const run = site.start('never ends');
    const end = ended(run);
    await printed(run, 'CREATED');
    killWithWorkers(run);
    await end;

    const other = site.url.replace('127.0.0.1', 'localhost');
    const { code, output } = await site.runAfterwards('next run', { CLEAN_UP_URL: other });

    expect(code).toBe(0);
    expect(output).toContain('created at another address');
    expect(site.deleted).toEqual([]);
    expect(await site.logs()).toHaveLength(1);
});

test('the command deletes at the address of every project, and fails for any other', async ({
    site,
}) => {
    const other = site.url.replace('127.0.0.1', 'localhost');
    for (const url of [site.url, other]) {
        const run = site.start('never ends', { CLEAN_UP_URL: url });
        const end = ended(run);
        await printed(run, 'CREATED');
        killWithWorkers(run);
        await end;
    }
    expect(site.items.size).toBe(2);

    const alone = await site.runAfterwards('the command', { [CLEAN_UP_ENV]: 'remove' });
    expect(alone.code).toBe(1);
    expect(alone.output).toContain('created at another address');
    expect(site.items.size).toBe(1);

    const both = await site.runAfterwards('the command', {
        [CLEAN_UP_ENV]: 'remove',
        CLEAN_UP_OTHER_URL: other,
    });
    expect(both.output).toContain('Deleted 1 left by earlier runs.');
    expect(both.output).not.toContain('Nothing is left');
    expect(both.code).toBe(0);
    expect([...site.items]).toEqual([]);
    expect(await site.logs()).toEqual([]);
});

for (const mode of ['list', 'remove']) {
    test(`the command to ${mode} names the folder in which nothing is left`, async ({ site }) => {
        const { code, output } = await site.run('the command', { [CLEAN_UP_ENV]: mode });
        const folder = join(basename(site.folder), 'playwright', '.clean-up');
        expect(output).toContain('Nothing is left of earlier runs in ');
        expect(output).toContain(`${folder}.`);
        expect(code).toBe(0);
    });
}

test('the default API identity deletes what its creator may not', async ({ site }) => {
    const { code, output } = await site.run('refused');
    expect(code).toBe(0);
    expect(output).not.toContain('was not deleted');
    expect(site.deleted.map((line) => line.split(' ')[1])).toEqual(['LIMITED', 'ADMIN']);
    expect([...site.items]).toEqual([]);
});

test('a refused deletion is a warning, and another identity can do it', async ({ site }) => {
    // With `cleanUp: { identity }`, nobody else tries.
    const { code, output } = await site.run('refused', { CLEAN_UP_AS: 'limited' });
    expect(code).toBe(0);
    expect(output).toContain('was not deleted: the API answered 403.');
    expect(site.items.size).toBe(1);

    await site.runAfterwards('next run', { CLEAN_UP_AS: 'admin' });
    expect(site.deleted.at(-1)).toContain('ADMIN');
    expect([...site.items]).toEqual([]);
});

for (const fault of ['redirects to the list', 'redirects to a page'] as const) {
    test(`does not follow a DELETE that ${fault}`, async ({ site }) => {
        site.items.add('/members/of-somebody-else');
        site.fault = fault;
        const { code, output } = await site.run('creates one', { CLEAN_UP_AS: 'admin' });

        expect(code).toBe(0);
        expect(output).toMatch(/was not deleted: the API answered 30[37]\./u);
        expect(site.deleted).toHaveLength(1);
        expect(site.items.size).toBe(2);
        expect(await site.logs()).toHaveLength(1);
    });
}

test('a DELETE that the server fails is a warning, and the next run repeats it', async ({
    site,
}) => {
    site.fault = 'fails';
    const { code, output } = await site.run('creates one', { CLEAN_UP_AS: 'admin' });
    expect(code).toBe(0);
    expect(output).toContain('was not deleted: the API answered 500.');
    expect(site.items.size).toBe(1);
    expect(await site.logs()).toHaveLength(1);

    site.fault = undefined;
    await site.runAfterwards('next run', { CLEAN_UP_AS: 'admin' });
    expect([...site.items]).toEqual([]);
    expect(await site.logs()).toEqual([]);
});

test('a DELETE that is never answered fails no test, now or in the next run', async ({ site }) => {
    test.slow();
    site.fault = 'never answers';
    for (const title of ['creates one', 'next run']) {
        const { code, output } = await site.runAfterwards(title);
        expect(output).toContain('was not deleted: the API did not answer in time.');
        expect(output).toContain('1 passed');
        expect(code).toBe(0);
    }

    site.fault = undefined;
    await site.runAfterwards('next run');
    expect([...site.items]).toEqual([]);
    expect(await site.logs()).toEqual([]);
});

for (const title of ['page that moves on', 'page at another address']) {
    test(`deletes what a ${title} creates`, async ({ site }) => {
        const { code, output } = await site.run(title);
        expect(output).toContain('1 passed');
        expect(code).toBe(0);
        expect(site.deleted).toHaveLength(1);
        expect([...site.items]).toEqual([]);
    });
}

for (const title of ['page with a mock', 'page whose server is down']) {
    test(`records nothing for a ${title}`, async ({ site }) => {
        const { output } = await site.run(title);
        expect(output).toContain('1 passed');
        expect(output).not.toContain('left');
        expect(site.deleted).toEqual([]);
        expect(await site.logs()).toEqual([]);
    });
}

test('says so when a page moves on before the identifier is known', async ({ site }) => {
    const { code, output } = await site.run('page that is gone');
    expect(code).toBe(0);
    expect(output).toContain('team /members may have something left');
    expect(site.items.size).toBe(1);
    expect(await site.logs()).toEqual([]);
});

test('deletes what a test registers itself', async ({ site }) => {
    expect((await site.run('tracked by hand')).output).toContain('1 passed');
    expect(site.deleted).toHaveLength(2);
    expect([...site.items]).toEqual([]);
});

test('keeps what a beforeAll hook creates for all of its tests', async ({ site }) => {
    expect((await site.run('hook data')).output).toContain('2 passed');
    expect(site.deleted).toHaveLength(1);
    expect([...site.items]).toEqual([]);
});

test('beforeAll hooks share a connection when their settings are the same', async ({ site }) => {
    const run = await site.run('one of several hooks');
    expect(run.output).toContain('OPEN 1\n');
    expect(run.output).toContain('4 passed');
    expect(site.deleted).toHaveLength(3);
    expect([...site.items]).toEqual([]);
});

test('each beforeAll hook deletes with its own headers', async ({ site }) => {
    expect((await site.run('hook of tenant')).output).toContain('3 passed');
    // The newest first.
    expect(site.tenants).toEqual(['c', 'b', 'a']);
    expect([...site.items]).toEqual([]);
});

test('a beforeAll hook deletes with the login that was saved last', async ({ site }) => {
    expect((await site.run('hook with a login')).output).toContain('2 passed');
    const [last, first] = site.cookies.filter((cookie) => cookie !== undefined);
    expect(first).toMatch(/^login=\d+$/);
    expect(last).toMatch(/^login=\d+$/);
    expect(last).not.toBe(first);
});
