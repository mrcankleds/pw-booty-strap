import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ISchemaCredential } from './bundle/index.ts';
import { loadSpec } from './load.ts';
import { isRecord, resolvePointer } from './json.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';

const FIXTURES = fileURLToPath(new URL('../../../../tests/api/fixtures/', import.meta.url));
const INFO = { title: 'T', version: '1' };

let project = '';
const SERVERS: Server[] = [];

beforeEach(async () => {
    project = await mkdtemp(join(tmpdir(), 'pb-load-'));
});

afterEach(async () => {
    SERVERS.splice(0).forEach((server) => {
        server.close();
    });
    await removeFolder(project);
});

/** Serves a body on 127.0.0.1, counting requests. */
async function serve(
    body: string,
    handler?: (url: string, response: ServerResponse) => boolean,
): Promise<{ url: string; origin: string; hits: () => number; stop: () => void }> {
    let hits = 0;
    const server = createServer((request, response) => {
        hits += 1;
        if (handler?.(request.url ?? '/', response) === true) {
            return;
        }
        response.setHeader('content-type', 'application/json');
        response.end(body);
    });
    SERVERS.push(server);
    await new Promise<void>((done) => {
        server.listen(0, '127.0.0.1', done);
    });
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    return {
        url: `http://127.0.0.1:${String(port)}/openapi.json`,
        origin: `http://127.0.0.1:${String(port)}`,
        hits: () => hits,
        stop: () => {
            server.close();
        },
    };
}

/** Awaits a promise that should reject and returns the error message. */
async function failure(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (error: unknown) {
        return error instanceof Error ? error.message : String(error);
    }
    return 'did not reject';
}

describe('loadSpec from a URL', () => {
    const body = JSON.stringify({ openapi: '3.0.3', info: INFO, paths: { '/a': {} } });

    test('writes a snapshot, and only rewrites it when it changed', async () => {
        const remote = await serve(body);
        const first = await loadSpec('users', remote.url, { cwd: project, offline: false });
        expect(first.snapshotPath).toBe('docs/api-schema/snapshots/users.json');
        expect(first.snapshotChanged).toBe(true);
        expect(resolvePointer(first.document, '#/paths/~1a')).toEqual({});
        expect(
            JSON.parse(
                await readFile(join(project, 'docs/api-schema/snapshots/users.json'), 'utf8'),
            ),
        ).toMatchObject({
            openapi: '3.0.3',
        });
        const second = await loadSpec('users', remote.url, { cwd: project, offline: false });
        expect(second.snapshotChanged).toBe(false);
        expect(second.warnings).toEqual([]);
    });

    test('falls back to the snapshot, with a warning, when the download fails', async () => {
        const remote = await serve(body);
        await loadSpec('users', remote.url, { cwd: project, offline: false });
        remote.stop();
        const result = await loadSpec('users', remote.url, { cwd: project, offline: false });
        expect(result.warnings[0]).toContain(
            'Using the snapshot docs/api-schema/snapshots/users.json',
        );
        expect(resolvePointer(result.document, '#/paths/~1a')).toEqual({});
    });

    test("never replaces a schema of the user's with a download", async () => {
        const own = join(project, 'docs/api-schema/users.json');
        await mkdir(join(project, 'docs/api-schema'), { recursive: true });
        await writeFile(own, '{ "mine": true }');
        const remote = await serve(body);
        await loadSpec('users', remote.url, { cwd: project, offline: false });
        expect(await readFile(own, 'utf8')).toBe('{ "mine": true }');
    });

    test.each(['{ "openapi": "3.0.3" }', 'not JSON'])(
        'refuses to replace a file in the place of the snapshot that holds %s',
        async (text) => {
            const own = join(project, 'docs/api-schema/snapshots/users.json');
            await mkdir(join(project, 'docs/api-schema/snapshots'), { recursive: true });
            await writeFile(own, text);
            const remote = await serve(body);
            expect(
                await failure(loadSpec('users', remote.url, { cwd: project, offline: false })),
            ).toContain('Refusing to replace docs/api-schema/snapshots/users.json');
            expect(await readFile(own, 'utf8')).toBe(text);
            expect(remote.hits()).toBe(0);
        },
    );

    test('reads the same document from the snapshot as from the download', async () => {
        const remote = await serve(body);
        const online = await loadSpec('users', remote.url, { cwd: project, offline: false });
        const offline = await loadSpec('users', remote.url, { cwd: project, offline: true });
        expect(offline.document).toEqual(online.document);
    });

    test('offline never touches the network', async () => {
        const remote = await serve(body);
        await loadSpec('users', remote.url, { cwd: project, offline: false });
        const hits = remote.hits();
        const result = await loadSpec('users', remote.url, { cwd: project, offline: true });
        expect(remote.hits()).toBe(hits);
        expect(result.warnings[0]).toContain('--offline was given');
    });

    test('fails clearly when there is no snapshot to fall back to', async () => {
        expect(
            await failure(
                loadSpec('users', 'http://127.0.0.1:1/openapi.json', {
                    cwd: project,
                    offline: false,
                }),
            ),
        ).toMatch(/no snapshot at docs\/api-schema\/snapshots\/users\.json/u);
        expect(
            await failure(
                loadSpec('users', 'http://127.0.0.1:1/openapi.json', {
                    cwd: project,
                    offline: true,
                }),
            ),
        ).toMatch(/--offline was given/u);
    });

    test('does not snapshot a response that is not a supported document', async () => {
        const remote = await serve(JSON.stringify({ asyncapi: '2.6.0', info: INFO, paths: {} }));
        expect(
            await failure(loadSpec('users', remote.url, { cwd: project, offline: false })),
        ).toMatch(/AsyncAPI/u);
        expect(existsSync(join(project, 'docs/api-schema/snapshots/users.json'))).toBe(false);
    });

    test('resolves a relative remote $ref against the URL and snapshots the bundle', async () => {
        const server = createServer((request, response) => {
            response.setHeader('content-type', 'application/json');
            response.end(
                request.url === '/api/shared.json'
                    ? JSON.stringify({ type: 'string' })
                    : JSON.stringify({
                          openapi: '3.0.3',
                          info: INFO,
                          paths: { '/a': { get: { responses: { 200: { $ref: 'shared.json' } } } } },
                      }),
            );
        });
        SERVERS.push(server);
        await new Promise<void>((done) => {
            server.listen(0, '127.0.0.1', done);
        });
        const address = server.address();
        const port = typeof address === 'object' && address !== null ? address.port : 0;
        const url = `http://127.0.0.1:${String(port)}/api/openapi.json`;
        const result = await loadSpec('users', url, { cwd: project, offline: false });
        expect(JSON.stringify(result.document)).not.toContain('shared.json');
        const snapshot = await readFile(
            join(project, 'docs/api-schema/snapshots/users.json'),
            'utf8',
        );
        expect(snapshot).not.toContain('shared.json');
    });

    test('a failed refresh keeps the previous snapshot', async () => {
        const good = await serve(body);
        await loadSpec('users', good.url, { cwd: project, offline: false });
        const path = join(project, 'docs/api-schema/snapshots/users.json');
        const before = await readFile(path, 'utf8');
        const broken = await serve(
            JSON.stringify({
                openapi: '3.0.3',
                info: INFO,
                paths: { '/b': { $ref: 'missing.json' } },
            }),
            (url, response) => {
                if (url === '/missing.json') {
                    response.statusCode = 404;
                    response.end('nope');
                    return true;
                }
                return false;
            },
        );
        const result = await loadSpec('users', broken.url, { cwd: project, offline: false });
        expect(result.warnings[0]).toContain('Using the snapshot');
        expect(await readFile(path, 'utf8')).toBe(before);
    });

    test('offline refuses a snapshot with external $refs without any request', async () => {
        const remote = await serve(body);
        await mkdir(join(project, 'docs/api-schema/snapshots'), { recursive: true });
        await writeFile(
            join(project, 'docs/api-schema/snapshots/users.json'),
            JSON.stringify({
                openapi: '3.0.3',
                info: INFO,
                paths: { '/a': { $ref: remote.url } },
            }),
        );
        expect(
            await failure(loadSpec('users', remote.url, { cwd: project, offline: true })),
        ).toMatch(/external \$refs/u);
        expect(remote.hits()).toBe(0);
    });

    test('explains a page that only displays the schema', async () => {
        const remote = await serve('<!DOCTYPE html>\n<html><title>API: docs</title></html>');
        expect(
            await failure(loadSpec('users', remote.url, { cwd: project, offline: false })),
        ).toContain('use the address of the schema itself');
    });

    test('saves YAML as a JSON snapshot, which gives the same document', async () => {
        const remote = await serve(
            `openapi: 3.0.3\ninfo: { title: T, version: '1' }\npaths:\n  /a: &a { x-day: 2026-01-01, x-most: .inf }\n  /b: *a\n`,
        );
        const online = await loadSpec('users', remote.url, { cwd: project, offline: false });
        const offline = await loadSpec('users', remote.url, { cwd: project, offline: true });
        expect(resolvePointer(online.document, '#/paths/~1b/x-day')).toBe('2026-01-01');
        expect(offline.document).toEqual(online.document);
    });
});

describe('loadSpec from a URL that needs a sign-in', () => {
    const body = JSON.stringify({ openapi: '3.0.3', info: INFO, paths: { '/a': {} } });
    const snapshot = 'docs/api-schema/snapshots/users.json';

    /** Serves the schema only to requests that send `Authorization: <accepted>`. */
    async function serveTo(
        accepted: string,
        status = 401,
    ): Promise<{ url: string; sent: (string | undefined)[] }> {
        const sent: (string | undefined)[] = [];
        const { url } = await serve(body, (_url, response) => {
            const { authorization } = response.req.headers;
            sent.push(authorization);
            if (authorization === accepted) {
                return false;
            }
            response.statusCode = status;
            response.end('{}');
            return true;
        });
        return { url, sent };
    }

    /** A credential with these values: the first, and one more for each time it is refused. */
    function credentialWith(...values: string[]): ISchemaCredential {
        return {
            identity: 'admin',
            header: 'Authorization',
            read: async (rejected) =>
                Promise.resolve(values[rejected === undefined ? 0 : 1] ?? values[0] ?? ''),
        };
    }

    test('sends the credential, and keeps it out of the snapshot', async () => {
        const remote = await serveTo('Bearer secret-1');
        const loaded = await loadSpec(
            'users',
            { url: remote.url, identity: 'admin' },
            { cwd: project, offline: false, credential: credentialWith('Bearer secret-1') },
        );
        expect(loaded.warnings).toEqual([]);
        expect(remote.sent).toEqual(['Bearer secret-1']);
        expect(await readFile(join(project, snapshot), 'utf8')).not.toContain('secret-1');
    });

    test('renews a refused token once', async () => {
        const remote = await serveTo('Bearer new');
        const credential = credentialWith('Bearer old', 'Bearer new');
        await loadSpec('users', remote.url, { cwd: project, offline: false, credential });
        expect(remote.sent).toEqual(['Bearer old', 'Bearer new']);

        const other = await serveTo('Bearer other');
        const options = { cwd: project, offline: false, credential };
        expect(await failure(loadSpec('users', other.url, options))).toContain('answered 401');
        expect(other.sent).toEqual(['Bearer old', 'Bearer new']);
    });

    test.each([401, 403])('stops on %d, although there is a snapshot', async (status) => {
        const open = await serve(body);
        const options = { cwd: project, offline: false };
        await loadSpec('users', open.url, options);
        const remote = await serveTo('Bearer right', status);

        const asNobody = await failure(loadSpec('users', remote.url, options));
        expect(asNobody).toContain(`answered ${String(status)}`);
        expect(asNobody).toContain('schema: { url, identity }');
        expect(asNobody).toContain('--offline');

        const credential = credentialWith('Bearer wrong');
        const asAdmin = await failure(loadSpec('users', remote.url, { ...options, credential }));
        expect(asAdmin).toContain('identity "admin"');
        expect(asAdmin).not.toContain('wrong');

        const offline = await loadSpec('users', remote.url, { ...options, offline: true });
        expect(offline.warnings[0]).toContain('Using the snapshot');
    });

    test('never sends the credential to another origin', async () => {
        const other = await serve(body);
        const remote = await serve(body, (_url, response) => {
            response.writeHead(302, { location: other.url });
            response.end();
            return true;
        });
        const credential = credentialWith('Bearer secret-1');
        expect(
            await failure(
                loadSpec('users', remote.url, { cwd: project, offline: false, credential }),
            ),
        ).toContain('different origin');
        expect(other.hits()).toBe(0);
    });

    test('does not repeat a token that a header cannot hold', async () => {
        const remote = await serve(body);
        const credential = credentialWith('Bearer secret-1\nmore');
        const message = await failure(
            loadSpec('users', remote.url, { cwd: project, offline: false, credential }),
        );
        expect(message).toContain('line break');
        expect(message).not.toContain('secret-1');
        expect(remote.hits()).toBe(0);
    });
});

describe('loadSpec from files', () => {
    test('reads a YAML file relative to the project and bundles external refs', async () => {
        const result = await loadSpec('users', 'v31/openapi.yaml', {
            cwd: FIXTURES,
            offline: false,
        });
        expect(result.snapshotPath).toBeUndefined();
        expect(JSON.stringify(result.document)).not.toContain('components.yaml');
    });

    test('defaults to docs/api-schema/<slug>.yaml', async () => {
        await mkdir(join(project, 'docs/api-schema'), { recursive: true });
        await writeFile(
            join(project, 'docs/api-schema/billing.yaml'),
            "openapi: 3.0.3\ninfo: { title: T, version: '1' }\npaths: {}\n",
        );
        const result = await loadSpec('billing', undefined, { cwd: project, offline: false });
        expect(result.document['openapi']).toBe('3.0.3');
    });

    test('lists the default paths when none exists', async () => {
        expect(
            await failure(loadSpec('billing', undefined, { cwd: project, offline: false })),
        ).toMatch(/docs\/api-schema\/billing\.json, docs\/api-schema\/billing\.yaml/u);
    });

    test('names the API and the file when the file does not exist', async () => {
        const problem = await loadSpec('shop', 'schemas/shpo.yaml', {
            cwd: project,
            offline: false,
        }).catch(String);
        expect(problem).toContain('The schema of "shop" does not exist: schemas/shpo.yaml.');
    });

    test('warns once about a reference that points at nothing, in a file and from a URL', async () => {
        const use = (name: string): object => ({ $ref: `#/components/schemas/${name}` });
        const properties = { pet: use('Pet'), typo: use('Pte'), again: use('Pte') };
        const schemas = {
            Pet: { type: 'object' },
            Animal: use('Pet'),
            Owner: { type: 'object', properties: { ...properties, name: use('Animal/name') } },
        };
        const text = JSON.stringify({
            openapi: '3.0.3',
            info: INFO,
            paths: {},
            components: { schemas },
        });
        await writeFile(join(project, 'typo.json'), text);
        const remote = await serve(text);
        for (const schema of ['typo.json', remote.url]) {
            const { warnings } = await loadSpec('pets', schema, { cwd: project, offline: false });
            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toContain('"#/components/schemas/Pte" points at nothing');
        }
    });

    test('warns once about YAML merge keys, in a file and from a URL', async () => {
        const text = [
            'openapi: 3.0.3',
            "info: { title: T, version: '1' }",
            "x-errors: &errors { '404': { description: none } }",
            'paths:',
            '  /pets/{id}:',
            '    get:',
            '      responses:',
            '        <<: *errors',
            "        '200': { description: ok }",
        ].join('\n');
        await writeFile(join(project, 'merge.yaml'), text);
        const remote = await serve(text);
        for (const [schema, label] of [
            ['merge.yaml', join(project, 'merge.yaml')],
            [remote.url, remote.url],
        ] as const) {
            const { warnings } = await loadSpec('pets', schema, { cwd: project, offline: false });
            expect(warnings).toEqual([
                `${label} has YAML merge keys (<<), which are not supported, so what they stand for is missing at #/paths/~1pets~1{id}/get/responses. Write it out there, or use a $ref.`,
            ]);
        }
    });

    test('names the referenced file that has the YAML merge keys', async () => {
        // The temporary folder of macOS is a link, and refs may not lead out of the project.
        const folder = await realpath(project);
        await writeFile(
            join(folder, 'root.yaml'),
            "openapi: 3.0.3\ninfo: { title: T, version: '1' }\npaths: { /a: { $ref: 'a.yaml#/a' } }\n",
        );
        await writeFile(join(folder, 'a.yaml'), 'x: &x { summary: A }\na: { <<: *x }\n');
        const { warnings } = await loadSpec('x', 'root.yaml', { cwd: folder, offline: false });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toStartWith(`${join(folder, 'a.yaml')} has YAML merge keys`);
        expect(warnings[0]).toContain('missing at #/a.');
    });

    test('names a reference into a section that does not exist, in a file and from a URL', async () => {
        const schema = { $ref: '#/definitions/User' };
        const content = { 'application/json': { schema } };
        const get = { responses: { '200': { description: 'ok', content } } };
        const text = JSON.stringify({ openapi: '3.0.3', info: INFO, paths: { '/me': { get } } });
        await writeFile(join(project, 'moved.json'), text);
        const remote = await serve(text);
        for (const source of ['moved.json', remote.url]) {
            const problem = await failure(
                loadSpec('moved', source, { cwd: project, offline: false }),
            );
            expect(problem).toContain('point at nothing in it: "#/definitions/User"');
        }
    });

    test('merges a list of files', async () => {
        await writeFile(
            join(project, 'a.yaml'),
            "openapi: 3.0.3\ninfo: { title: T, version: '1' }\npaths: { /a: {} }\ncomponents: { schemas: { A: {} } }\n",
        );
        await writeFile(
            join(project, 'b.yaml'),
            "openapi: 3.0.3\ninfo: { title: B, version: '2' }\npaths: { /b: {} }\ncomponents: { schemas: { B: {} } }\n",
        );
        const result = await loadSpec('x', ['a.yaml', 'b.yaml'], { cwd: project, offline: false });
        const paths = result.document['paths'];
        expect(isRecord(paths) ? Object.keys(paths) : []).toEqual(['/a', '/b']);
        expect(resolvePointer(result.document, '#/components/schemas/B')).toEqual({});
        expect(resolvePointer(result.document, '#/info/title')).toBe('T');
    });

    test('rejects clashing entries, mixed versions and URLs in a list', async () => {
        await writeFile(
            join(project, 'a.yaml'),
            "openapi: 3.0.3\ninfo: { title: T, version: '1' }\npaths: { /a: {} }\n",
        );
        await writeFile(
            join(project, 'v2.json'),
            JSON.stringify({ swagger: '2.0', info: INFO, paths: {} }),
        );
        const options = { cwd: project, offline: false };
        expect(await failure(loadSpec('x', ['a.yaml', 'a.yaml'], options))).toMatch(
            /paths "\/a" is defined twice/u,
        );
        expect(await failure(loadSpec('x', ['a.yaml', 'v2.json'], options))).toMatch(
            /not the same OpenAPI version/u,
        );
        expect(await failure(loadSpec('x', ['a.yaml', 'http://x.test/o.json'], options))).toMatch(
            /may only contain files/u,
        );
    });
});
