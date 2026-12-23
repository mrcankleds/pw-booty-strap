import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

// Generation runs in `node` rather than in this Bun process, because Node is what most users have.

// Each run starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(60_000);

/** The generator as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('generate.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ generateApis }) => {
    const [cwd, config, offline] = process.argv.slice(2);
    await generateApis(JSON.parse(config), { cwd, offline: offline === 'true' });
});`;
const SPEC = {
    openapi: '3.0.3',
    info: { title: 'Boundary', version: '1' },
    paths: { '/status': { get: { responses: { '204': { description: 'ok' } } } } },
};

let root = '';
let project = '';
let outside = '';

beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'pb generate boundary-'));
    project = join(root, 'project');
    outside = join(root, 'outside');
    await mkdir(project);
    await mkdir(outside);
    await writeFile(join(project, 'package.json'), '{ "type": "module" }');
    await writeFile(join(project, 'schema.json'), JSON.stringify(SPEC));
});
afterEach(async () => {
    await removeFolder(root);
});

/** Runs the generator under Node. */
async function generate(
    schema = 'schema.json',
    cwd = project,
    offline = false,
): Promise<{ readonly code: number; readonly stderr: string }> {
    const config = JSON.stringify({ api: { example: { schema } } });
    const child = Bun.spawn(['node', '-e', RUNNER, ENTRY, cwd, config, String(offline)], {
        stdout: 'ignore',
        stderr: 'pipe',
    });
    const [stderr, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
    return { code, stderr };
}

/**
 * Links a project path to a target. A folder is linked with a junction on Windows, which needs no
 * privilege. Elsewhere the type is ignored.
 */
async function link(
    path: string,
    target: string,
    type: 'file' | 'junction' = 'junction',
): Promise<void> {
    await mkdir(dirname(join(project, path)), { recursive: true });
    await symlink(target, join(project, path), type);
}

describe('generator write boundary', () => {
    test("refuses to empty a client folder that holds a user's file, writing nothing", async () => {
        const folder = join(project, 'tests/api/example/generated');
        await mkdir(join(folder, 'helpers'), { recursive: true });
        await writeFile(join(folder, 'helpers', 'mine.ts'), '// mine');

        const { code, stderr } = await generate();

        expect(code).not.toBe(0);
        expect(stderr).toContain(join('tests/api/example/generated/helpers/mine.ts'));
        expect(stderr).toContain('Nothing was written.');
        expect(await readFile(join(folder, 'helpers', 'mine.ts'), 'utf8')).toBe('// mine');
        expect(await readdir(join(project, 'tests/api/example'))).toEqual(['generated']);
        expect(await readdir(join(project, 'tests/api'))).toEqual(['example']);
    });

    test('empties a client folder with only its own files and those of the system', async () => {
        expect((await generate()).code).toBe(0);
        const folder = join(project, 'tests/api/example/generated');
        await writeFile(join(folder, '.DS_Store'), '');
        expect(await generate()).toMatchObject({ code: 0 });
        expect(await readdir(folder)).toContain('sdk.gen.ts');
    });

    for (const path of ['tests', 'tests/api', 'tests/api/example', 'tests/api/example/generated']) {
        test(`refuses a symlinked ${path}, writing nothing`, async () => {
            await writeFile(join(outside, 'mine.txt'), 'mine');
            await link(path, outside);
            const { code, stderr } = await generate();
            expect(code).not.toBe(0);
            expect(stderr).toContain('symbolic link');
            expect(await readdir(outside)).toEqual(['mine.txt']);
        });
    }

    for (const path of [
        'tests/api/index.ts',
        'tests/api/example/index.ts',
        'tests/api/example/auth.ts',
    ]) {
        test(`refuses a dangling ${path} link, before writing anything`, async () => {
            await link(path, join(outside, 'missing.ts'), 'file');
            const { code, stderr } = await generate();
            expect(code).not.toBe(0);
            expect(stderr).toContain('symbolic link');
            expect(await readdir(outside)).toEqual([]);
            expect(await readdir(join(project, 'tests/api/example')).catch(() => [])).not.toContain(
                'generated',
            );
        });
    }

    test("keeps the user's own linked auth file", async () => {
        await writeFile(join(outside, 'auth.ts'), '// mine\n');
        await link('tests/api/example/auth.ts', join(outside, 'auth.ts'), 'file');
        expect((await generate()).code).toBe(0);
        expect(await readFile(join(outside, 'auth.ts'), 'utf8')).toBe('// mine\n');
    });

    test('allows a project root that is itself a link', async () => {
        const linked = join(root, 'linked');
        await symlink(project, linked, 'junction');
        expect((await generate('schema.json', linked)).code).toBe(0);
        expect(await readdir(join(project, 'tests/api'))).toContain('index.ts');
    });

    for (const path of [
        'docs',
        'docs/api-schema/snapshots',
        'docs/api-schema/snapshots/example.json',
    ]) {
        test(`refuses to save a snapshot through a symlinked ${path}`, async () => {
            let downloads = 0;
            const server = Bun.serve({
                port: 0,
                hostname: '127.0.0.1',
                fetch: () => {
                    downloads += 1;
                    return Response.json(SPEC);
                },
            });
            try {
                await (path.endsWith('.json')
                    ? link(path, join(outside, 'missing.json'), 'file')
                    : link(path, outside));
                const { code, stderr } = await generate(`${server.url.origin}/openapi.json`);
                expect(code).not.toBe(0);
                expect(stderr).toContain('symbolic link');
                expect(downloads).toBe(0);
                expect(await readdir(outside)).toEqual([]);
            } finally {
                await server.stop(true);
            }
        });
    }

    test('an offline run may read a snapshot through a link, as it writes none', async () => {
        await writeFile(join(outside, 'example.json'), JSON.stringify(SPEC));
        await link('docs/api-schema/snapshots', outside);
        expect((await generate('http://127.0.0.1:9/openapi.json', project, true)).code).toBe(0);
        expect(await readdir(outside)).toEqual(['example.json']);
    });
});
