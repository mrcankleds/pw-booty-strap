import { beforeAll, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runExport } from '../../lib/testing/run-export.ts';
import { temporaryFolder } from '../../lib/testing/temporary-folder.ts';

// Field names that mean something to JavaScript itself must reach the generated values as fields.

const ENTRY = new URL('generate.ts', import.meta.url);

/** A schema written as text, because `__proto__` in an object literal would not become a key. */
const SCHEMA = `{
    "openapi": "3.1.0",
    "info": { "title": "t", "version": "1" },
    "paths": { "/things": { "post": {
        "requestBody": { "required": true, "content": { "application/json": { "schema": {
            "type": "object",
            "required": ["__proto__", "constructor"],
            "properties": { "__proto__": { "type": "string" }, "constructor": { "type": "string" } }
        } } } },
        "responses": { "201": { "description": "ok" } }
    } } }
}`;

let project = '';

beforeAll(async () => {
    project = await temporaryFolder('pb-names-');
    await mkdir(join(project, 'tests/auth'), { recursive: true });
    await writeFile(join(project, 'tests/auth/identities.ts'), 'export const IDENTITIES = {};\n');
    await writeFile(join(project, 'schema.json'), SCHEMA);
    const config = {
        apiOptions: { cleanUp: true, generateTests: true },
        api: { pets: { schema: 'schema.json', baseUrl: 'http://127.0.0.1:4999' } },
    };
    const { stderr } = await runExport(ENTRY, 'generateApis', [
        config,
        { cwd: project, offline: true },
    ]);
    expect(stderr).toBe('');
}, 60_000);

test('keeps __proto__ and constructor as fields of the body that is sent', async () => {
    const data = await readFile(join(project, 'tests/generated/api/pets/things/data.ts'), 'utf8');
    expect(data).toContain("['__proto__']: uniqueText(");
    expect(data).toContain('constructor: uniqueText(');
});
