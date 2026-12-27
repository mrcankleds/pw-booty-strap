import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleFile, bundleUrl } from './guarded.ts';
import { MAX_DOCUMENT_BYTES, MAX_DOCUMENTS } from './budget.ts';
import { RefPolicyError } from './ref-policy-error.ts';
import { loadSpec } from '../load.ts';
import { removeFolder } from '../../../../lib/testing/remove-folder.ts';

const INFO = { title: 'T', version: '1' };
const SCHEMA = { type: 'object', properties: { id: { type: 'string' } } };

/** A scratch area: `outside/` is beside the project, `project/` is the project root. */
let area = '';
let project = '';
let outside = '';
const SERVERS: Server[] = [];

beforeEach(async () => {
    area = await realpath(await mkdtemp(join(tmpdir(), 'pb-guard-')));
    project = join(area, 'my project');
    outside = join(area, 'outside');
    await mkdir(project, { recursive: true });
    await mkdir(outside, { recursive: true });
});

afterEach(async () => {
    SERVERS.splice(0).forEach((server) => {
        server.close();
    });
    await removeFolder(area);
});

/** The handler of a test server: returns `true` when it answered the request itself. */
type THandler = (url: string, response: ServerResponse) => boolean;

/** Serves on 127.0.0.1, counting requests. */
async function serve(handler: THandler): Promise<{ origin: string; hits: () => number }> {
    let hits = 0;
    const server = createServer((request, response) => {
        hits += 1;
        if (!handler(request.url ?? '/', response)) {
            response.statusCode = 404;
            response.end('not found');
        }
    });
    SERVERS.push(server);
    await new Promise<void>((done) => {
        server.listen(0, '127.0.0.1', done);
    });
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    return { origin: `http://127.0.0.1:${String(port)}`, hits: () => hits };
}

/** Answers a path with a JSON body. */
function json(path: string, body: unknown): THandler {
    return (url, response) => {
        if (url !== path) {
            return false;
        }
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(body));
        return true;
    };
}

/** Combines handlers: the first that answers wins. */
function either(...handlers: THandler[]): THandler {
    return (url, response) => handlers.some((handler) => handler(url, response));
}

/** A document with one path whose response schema is the given `$ref`. */
function specWith(ref: string): Record<string, unknown> {
    return {
        openapi: '3.0.3',
        info: INFO,
        paths: {
            '/a': {
                get: {
                    responses: {
                        '200': {
                            description: 'ok',
                            content: { 'application/json': { schema: { $ref: ref } } },
                        },
                    },
                },
            },
        },
    };
}

/** A document with one schema for each given `$ref`. */
function specWithMany(refs: readonly string[]): Record<string, unknown> {
    const schemas = Object.fromEntries(refs.map(($ref, index) => [`S${String(index)}`, { $ref }]));
    return { openapi: '3.0.3', info: INFO, paths: {}, components: { schemas } };
}

/** Awaits a promise that should reject and returns the error. */
async function failure(promise: Promise<unknown>): Promise<unknown> {
    try {
        await promise;
    } catch (error: unknown) {
        return error;
    }
    return undefined;
}

/** Loads a file spec from the project root. */
async function loadFile(path: string): Promise<unknown> {
    return loadSpec('x', path, { cwd: project, offline: false });
}

describe('file schemas', () => {
    test('refuse a ref outside the project and the spec folder', async () => {
        await writeFile(join(outside, 'secret.json'), JSON.stringify(SCHEMA));
        await writeFile(
            join(project, 'api.json'),
            JSON.stringify(specWith('../outside/secret.json')),
        );
        const error = await failure(loadFile('api.json'));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('../outside/secret.json');
        expect(String(error)).toContain('Move the file inside the project');
    });

    test('refuse an absolute ref outside the project', async () => {
        const file = join(outside, 'secret.json');
        await writeFile(file, JSON.stringify(SCHEMA));
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith(file)));
        expect(await failure(loadFile('api.json'))).toBeInstanceOf(RefPolicyError);
    });

    test('refuse a symlink that leads outside', async () => {
        await writeFile(join(outside, 'secret.json'), JSON.stringify(SCHEMA));
        await symlink(join(outside, 'secret.json'), join(project, 'link.json'), 'file');
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith('link.json')));
        expect(await failure(loadFile('api.json'))).toBeInstanceOf(RefPolicyError);
    });

    test('refuse nested refs that leave the project', async () => {
        await writeFile(join(outside, 'secret.json'), JSON.stringify(SCHEMA));
        await writeFile(
            join(project, 'common.json'),
            JSON.stringify({ Wrapper: { $ref: '../outside/secret.json' } }),
        );
        await writeFile(
            join(project, 'api.json'),
            JSON.stringify(specWith('common.json#/Wrapper')),
        );
        expect(await failure(loadFile('api.json'))).toBeInstanceOf(RefPolicyError);
    });

    test('allow ../common.json inside the project, in a folder with spaces', async () => {
        await mkdir(join(project, 'specs'), { recursive: true });
        await writeFile(join(project, 'common.json'), JSON.stringify({ Thing: SCHEMA }));
        await writeFile(
            join(project, 'specs', 'api.json'),
            JSON.stringify(specWith('../common.json#/Thing')),
        );
        const { document } = await loadSpec('x', 'specs/api.json', {
            cwd: project,
            offline: false,
        });
        expect(JSON.stringify(document)).toContain('"id"');
        expect(JSON.stringify(document)).not.toContain('common.json');
    });

    test('allow refs beside a root spec that is outside the project', async () => {
        await writeFile(join(outside, 'part.json'), JSON.stringify(SCHEMA));
        await writeFile(join(outside, 'api.json'), JSON.stringify(specWith('part.json')));
        const { document } = await loadSpec('x', join(outside, 'api.json'), {
            cwd: project,
            offline: false,
        });
        expect(JSON.stringify(document)).toContain('"id"');
    });

    test('refuse network refs without any request, and keep the query out of the message', async () => {
        const remote = await serve(json('/s.json', SCHEMA));
        const ref = `${remote.origin}/s.json?token=hunter2`;
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith(ref)));
        const error = await failure(loadFile('api.json'));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain(`${remote.origin}/s.json?[redacted]`);
        expect(String(error)).not.toContain('hunter2');
        expect(remote.hits()).toBe(0);
    });

    test('refuse file: URLs', async () => {
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith('file:///etc/hosts')));
        expect(await failure(loadFile('api.json'))).toBeInstanceOf(RefPolicyError);
    });

    test('refuse a network ref hidden in a nested file', async () => {
        const remote = await serve(json('/s.json', SCHEMA));
        await writeFile(
            join(project, 'common.json'),
            JSON.stringify({ Thing: { $ref: `${remote.origin}/s.json` } }),
        );
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith('common.json#/Thing')));
        expect(await failure(loadFile('api.json'))).toBeInstanceOf(RefPolicyError);
        expect(remote.hits()).toBe(0);
    });

    test('vet a file again for each link path, because relative refs follow the link', async () => {
        const server = await serve(json('/schema.json', SCHEMA));
        const real = join(project, 'deep', 'a');
        await mkdir(real, { recursive: true });
        await writeFile(join(real, 'inner.json'), JSON.stringify({ $ref: '../target.json' }));
        await writeFile(join(project, 'deep', 'target.json'), JSON.stringify(SCHEMA));
        // Through the link, `../target.json` is this file, outside the project.
        await writeFile(
            join(area, 'target.json'),
            JSON.stringify({ properties: { x: { $ref: `${server.origin}/schema.json` } } }),
        );
        await symlink(join(real, 'inner.json'), join(project, 'link.json'), 'file');
        await writeFile(
            join(project, 'api.json'),
            JSON.stringify({
                openapi: '3.0.3',
                info: INFO,
                paths: {},
                components: {
                    schemas: { A: { $ref: 'link.json' }, B: { $ref: 'deep/a/inner.json' } },
                },
            }),
        );
        const error = await failure(loadSpec('x', 'api.json', { cwd: project, offline: true }));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(server.hits()).toBe(0);
    });

    test('refuse an oversized file', async () => {
        await writeFile(
            join(project, 'api.json'),
            `{"padding":"${'x'.repeat(MAX_DOCUMENT_BYTES)}"}`,
        );
        expect(String(await failure(loadFile('api.json')))).toContain('byte limit');
    });

    test('refuse a ref that is not valid percent-encoding', async () => {
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith('bad%zz.json')));
        const error = await failure(loadFile('api.json'));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('not a valid path');
    });

    test('name the ref that points at a missing file', async () => {
        await writeFile(join(project, 'api.json'), JSON.stringify(specWith('missing.json')));
        const error = await failure(loadFile('api.json'));
        expect(String(error)).toContain('missing.json');
        expect(String(error)).toContain('cannot be read');
    });

    test('refuse more files than the limit', async () => {
        const names = Array.from(
            { length: MAX_DOCUMENTS },
            (_, index) => `part${String(index)}.json`,
        );
        await Promise.all(names.map(async (name) => writeFile(join(project, name), '{}')));
        await writeFile(join(project, 'api.json'), JSON.stringify(specWithMany(names)));
        const error = await failure(loadFile('api.json'));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('references more than');
    });
});

describe('URL schemas', () => {
    test('bundle same-origin relative refs', async () => {
        const remote = await serve(
            either(
                json('/v1/openapi.json', specWith('parts/thing.json')),
                json('/v1/parts/thing.json', SCHEMA),
            ),
        );
        const { document } = await loadSpec('x', `${remote.origin}/v1/openapi.json`, {
            cwd: project,
            offline: false,
        });
        expect(JSON.stringify(document)).toContain('"id"');
        expect(JSON.stringify(document)).not.toContain('thing.json');
    });

    test('refuse file refs, even when a snapshot exists', async () => {
        const good = await serve(
            json('/openapi.json', { openapi: '3.0.3', info: INFO, paths: {} }),
        );
        await loadSpec('x', `${good.origin}/openapi.json`, { cwd: project, offline: false });
        const before = await readFile(join(project, 'docs/api-schema/snapshots/x.json'), 'utf8');
        const bad = await serve(json('/openapi.json', specWith('file:///etc/hosts')));
        const error = await failure(
            loadSpec('x', `${bad.origin}/openapi.json`, { cwd: project, offline: false }),
        );
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('file:///etc/hosts');
        expect(await readFile(join(project, 'docs/api-schema/snapshots/x.json'), 'utf8')).toBe(
            before,
        );
    });

    test('refuse a protocol-relative ref to another host', async () => {
        const bad = await serve(json('/openapi.json', specWith('//other.example/x.json')));
        expect(
            await failure(
                loadSpec('x', `${bad.origin}/openapi.json`, { cwd: project, offline: false }),
            ),
        ).toBeInstanceOf(RefPolicyError);
    });

    test('refuse cross-origin refs without contacting that origin', async () => {
        const other = await serve(json('/s.json', SCHEMA));
        const bad = await serve(json('/openapi.json', specWith(`${other.origin}/s.json`)));
        const error = await failure(
            loadSpec('x', `${bad.origin}/openapi.json`, { cwd: project, offline: false }),
        );
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('different origin');
        expect(other.hits()).toBe(0);
    });

    test('refuse refs that carry credentials', async () => {
        const remote = await serve(json('/openapi.json', {}));
        const withUser = `http://user:pw@${new URL(remote.origin).host}/s.json`;
        const bad = await serve(json('/openapi.json', specWith(withUser)));
        const error = await failure(
            loadSpec('x', `${bad.origin}/openapi.json`, { cwd: project, offline: false }),
        );
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).not.toContain('pw@');
    });

    test('refuse a schema URL with credentials, without repeating them', async () => {
        const remote = await serve(json('/openapi.json', {}));
        const { host } = new URL(remote.origin);
        const options = { cwd: project, offline: false };
        const error = await failure(
            loadSpec('x', `http://user:pw-1@${host}/openapi.json?token=t-2`, options),
        );
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('user name or password');
        expect(String(error)).not.toMatch(/user:|pw-1|t-2/u);
        expect(remote.hits()).toBe(0);
    });

    test('refuse a schema URL that is not valid, without repeating it', async () => {
        const options = { cwd: project, offline: false };
        const error = await failure(loadSpec('x', 'http://user:pw-1@bad host/s.json', options));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('not a valid URL');
        expect(String(error)).not.toContain('pw-1');
    });

    test('refuse a redirect that adds credentials, without repeating them', async () => {
        const remote: { origin: string; hits: () => number } = await serve((_url, response) => {
            response.statusCode = 302;
            response.setHeader(
                'location',
                `http://user:pw-1@${new URL(remote.origin).host}/s.json`,
            );
            response.end();
            return true;
        });
        const error = await failure(
            loadSpec('x', `${remote.origin}/s.json`, { cwd: project, offline: false }),
        );
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).not.toContain('pw-1');
        expect(remote.hits()).toBe(1);
    });

    test('follow same-origin redirects and refuse cross-origin ones', async () => {
        const other = await serve(
            json('/openapi.json', { openapi: '3.0.3', info: INFO, paths: {} }),
        );
        const redirect =
            (from: string, to: string): THandler =>
            (url, response) => {
                if (url !== from) {
                    return false;
                }
                response.statusCode = 302;
                response.setHeader('location', to);
                response.end();
                return true;
            };
        const remote = await serve(
            either(
                redirect('/old.json', '/openapi.json'),
                redirect('/leak.json', `${other.origin}/openapi.json`),
                json('/openapi.json', { openapi: '3.0.3', info: INFO, paths: {} }),
            ),
        );
        const options = { cwd: project, offline: false };
        const followed = await loadSpec('x', `${remote.origin}/old.json`, options);
        expect(followed.document['openapi']).toBe('3.0.3');
        const error = await failure(loadSpec('y', `${remote.origin}/leak.json`, options));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('different origin');
        expect(other.hits()).toBe(0);
    });

    test('refuse an oversized download', async () => {
        const remote = await serve((url, response) => {
            if (url !== '/openapi.json') {
                return false;
            }
            response.setHeader('content-type', 'application/json');
            response.end(' '.repeat(MAX_DOCUMENT_BYTES + 1));
            return true;
        });
        const error = await failure(
            loadSpec('x', `${remote.origin}/openapi.json`, { cwd: project, offline: false }),
        );
        expect(String(error)).toContain('byte limit');
    });

    test('stop following a redirect loop', async () => {
        const remote = await serve((_url, response) => {
            response.statusCode = 302;
            response.setHeader('location', '/again.json');
            response.end();
            return true;
        });
        const error = await failure(bundleUrl(`${remote.origin}/openapi.json`));
        expect(String(error)).toContain('redirected more than');
        expect(remote.hits()).toBeLessThan(10);
    });

    test('refuse a redirect without a location', async () => {
        const remote = await serve((_url, response) => {
            response.statusCode = 302;
            response.end();
            return true;
        });
        const error = await failure(bundleUrl(`${remote.origin}/openapi.json`));
        expect(String(error)).toContain('without a usable location');
    });

    test('refuse a response that is neither JSON nor YAML, or not an object', async () => {
        const remote = await serve(
            either(json('/list.json', []), (url, response) => {
                if (url !== '/page.html') {
                    return false;
                }
                response.end('<html>');
                return true;
            }),
        );
        expect(String(await failure(bundleUrl(`${remote.origin}/page.html`)))).toContain(
            'did not return JSON or YAML',
        );
        expect(String(await failure(bundleUrl(`${remote.origin}/list.json`)))).toContain(
            'not an OpenAPI',
        );
    });

    test('read YAML, whatever the address ends in, with refs from JSON to YAML and back', async () => {
        const header = `openapi: 3.1.0\ninfo: { title: T, version: '1' }\npaths: {}\n`;
        const schemas = `components: { schemas: { A: { $ref: '/part.json' } } }`;
        const remote = await serve(
            either(
                json('/part.json', { type: 'array', items: { $ref: '/more.yml' } }),
                (url, response) => {
                    response.end(url === '/more.yml' ? 'type: integer' : `${header}${schemas}`);
                    return true;
                },
            ),
        );
        for (const path of ['q/openapi', 'openapi.yaml', 'openapi.json', 'api-docs.yaml?group=1']) {
            const text = JSON.stringify(await bundleUrl(`${remote.origin}/${path}`));
            expect(text).toContain('"type":"array"');
            expect(text).toContain('"type":"integer"');
            expect(text).not.toMatch(/part\.json|more\.yml/u);
        }
    });

    test('ask for JSON first, and accept what else there is', async () => {
        const accepted: unknown[] = [];
        const server = createServer((request, response) => {
            accepted.push(request.headers.accept);
            response.end(JSON.stringify(specWithMany([])));
        });
        SERVERS.push(server);
        await new Promise<void>((done) => {
            server.listen(0, '127.0.0.1', done);
        });
        const address = server.address();
        const port = typeof address === 'object' && address !== null ? address.port : 0;
        await bundleUrl(`http://127.0.0.1:${String(port)}/v3/api-docs`);
        expect(accepted).toEqual(['application/json, */*;q=0.1']);
    });

    test('refuse a ref that is not a valid URL', async () => {
        const remote = await serve(json('/openapi.json', specWith(' padded.json')));
        const error = await failure(bundleUrl(`${remote.origin}/openapi.json`));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('not a valid URL');
    });

    test('refuse more documents than the limit', async () => {
        const names = Array.from(
            { length: MAX_DOCUMENTS },
            (_, index) => `part${String(index)}.json`,
        );
        const remote = await serve(
            either(json('/openapi.json', specWithMany(names)), (_url, response) => {
                response.end('{}');
                return true;
            }),
        );
        const error = await failure(bundleUrl(`${remote.origin}/openapi.json`));
        expect(error).toBeInstanceOf(RefPolicyError);
        expect(String(error)).toContain('references more than');
        expect(remote.hits()).toBe(MAX_DOCUMENTS);
    });
});

describe('whole-load limits', () => {
    /** Four refs of about 300 bytes each: every document is small, but together they are not. */
    const parts = ['a.json', 'b.json', 'c.json', 'd.json'];
    const part = { type: 'object', description: 'x'.repeat(300) };

    /** Answers any path after a delay, so that time can run out between documents. */
    function slow(delayMs: number): THandler {
        return (_url, response) => {
            setTimeout(() => {
                response.setHeader('content-type', 'application/json');
                response.end(JSON.stringify(part));
            }, delayMs);
            return true;
        };
    }

    test('refuse URL documents that are small alone but too large together', async () => {
        const remote = await serve(
            either(json('/openapi.json', specWithMany(parts)), (_url, response) => {
                response.end(JSON.stringify(part));
                return true;
            }),
        );
        const limits = { documentBytes: 1000, totalBytes: 1000 };
        const error = await failure(bundleUrl(`${remote.origin}/openapi.json`, { limits }));
        expect(String(error)).toContain('for all of its documents together');
        expect(remote.hits()).toBeLessThan(parts.length + 1);
        const bundled = await bundleUrl(`${remote.origin}/openapi.json`, {
            limits: { totalBytes: 10_000 },
        });
        expect(bundled['openapi']).toBe('3.0.3');
    });

    test('refuse files that are small alone but too large together', async () => {
        await writeFile(join(project, 'openapi.json'), JSON.stringify(specWithMany(parts)));
        await Promise.all(
            parts.map(async (name) => writeFile(join(project, name), JSON.stringify(part))),
        );
        const root = join(project, 'openapi.json');
        const error = await failure(bundleFile(root, project, { limits: { totalBytes: 1000 } }));
        expect(String(error)).toContain('for all of its documents together');
        const bundled = await bundleFile(root, project, { limits: { totalBytes: 10_000 } });
        expect(bundled['openapi']).toBe('3.0.3');
    });

    /** Lines of aliases to aliases: each level stands for ten of the one before. */
    function bomb(levels: number): string {
        const lines = Array.from({ length: levels }, (_, level) => {
            const items = Array.from({ length: 10 }, () =>
                level === 0 ? 'x' : `*a${String(level - 1)}`,
            );
            return `  a${String(level)}: &a${String(level)} [${items.join(', ')}]\n`;
        });
        return `openapi: 3.1.0\ninfo: { title: T, version: '1' }\npaths: {}\nx-more:\n${lines.join('')}`;
    }

    /** Loads the same YAML from a URL and from a file, and returns both errors. */
    async function failures(text: string, limits = {}): Promise<string[]> {
        const remote = await serve((_url, response) => {
            response.end(text);
            return true;
        });
        const file = join(project, 'openapi.yaml');
        await writeFile(file, text);
        return [
            String(await failure(bundleUrl(`${remote.origin}/openapi.yaml`, { limits }))),
            String(await failure(bundleFile(file, project, { limits }))),
        ];
    }

    test('refuse YAML that is small until its aliases are written out', async () => {
        const text = bomb(20);
        expect(text.length).toBeLessThan(2000);
        for (const error of await failures(text)) {
            expect(error).toContain('when its YAML aliases are written out');
        }
    });

    test('count YAML aliases towards the limit for all documents', async () => {
        for (const error of await failures(bomb(3), { totalBytes: 1500 })) {
            expect(error).toContain('for all of its documents together');
        }
    });

    test('refuse a YAML alias inside itself', async () => {
        for (const error of await failures(`${bomb(1)}  loop: &loop { next: *loop }\n`)) {
            expect(error).toContain('Use a $ref there instead');
        }
    });

    test('write out the YAML aliases of an ordinary schema', async () => {
        expect(await failures(bomb(3))).toEqual(['undefined', 'undefined']);
    });

    test('stop when the whole load takes too long, though each request is quick enough', async () => {
        const remote = await serve(either(json('/openapi.json', specWithMany(parts)), slow(80)));
        const limits = { requestTimeoutMs: 5000, totalTimeoutMs: 200 };
        const error = await failure(bundleUrl(`${remote.origin}/openapi.json`, { limits }));
        expect(String(error)).toContain('ms limit for a whole schema');
    });

    test('stop when cancelled, without falling back to the snapshot', async () => {
        await mkdir(join(project, 'docs/api-schema/snapshots'), { recursive: true });
        await writeFile(
            join(project, 'docs/api-schema/snapshots/x.json'),
            JSON.stringify({
                'x-pw-booty-strap-snapshot': '',
                openapi: '3.0.3',
                info: INFO,
                paths: {},
            }),
        );
        const remote = await serve(either(json('/openapi.json', specWithMany(parts)), slow(500)));
        const controller = new AbortController();
        setTimeout(() => {
            controller.abort();
        }, 50);
        const error = await failure(
            loadSpec('x', `${remote.origin}/openapi.json`, {
                cwd: project,
                offline: false,
                signal: controller.signal,
            }),
        );
        expect(String(error)).toContain('was cancelled');
    });
});
