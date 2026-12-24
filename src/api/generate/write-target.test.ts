import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

const ENTRY = new URL('generate.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ generateApis }) => {
    const result = await generateApis(JSON.parse(process.argv[2]), { cwd: process.argv[3], offline: true });
    process.stdout.write(JSON.stringify(result.warnings));
});`;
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
    const run = spawnSync('node', ['-e', RUNNER, ENTRY, JSON.stringify(config), project], {
        encoding: 'utf8',
    });
    expect(run.stdout).toContain('https://api.example.test');
    await removeFolder(project);
}, 60_000);
