import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../lib/testing/remove-folder.ts';
import { runExport } from '../../lib/testing/run-export.ts';

const ENTRY = new URL('generate.ts', import.meta.url);
const SCHEMA = JSON.stringify({
    openapi: '3.1.0',
    info: { title: 't', version: '1' },
    servers: [{ url: 'https://api.example.test/v1' }],
    paths: { '/things': { get: { responses: { 200: { description: 'ok' } } } } },
});

test('says which server generated tests will write to, when only the schema names it', async () => {
    const project = await mkdtemp(join(tmpdir(), 'pb-target-'));
    await mkdir(join(project, 'tests/auth'), { recursive: true });
    await writeFile(join(project, 'tests/auth/identities.ts'), 'export const IDENTITIES = {};\n');
    await writeFile(join(project, 'schema.json'), SCHEMA);
    const config = {
        apiOptions: { cleanUp: true, generateTests: true },
        api: { pets: { schema: 'schema.json' } },
    };
    const { stdout } = await runExport(ENTRY, 'generateApis', [
        config,
        { cwd: project, offline: true },
    ]);
    expect(JSON.parse(stdout)).toHaveProperty(
        'warnings',
        expect.arrayContaining([expect.stringContaining('https://api.example.test')]),
    );
    await removeFolder(project);
}, 60_000);
