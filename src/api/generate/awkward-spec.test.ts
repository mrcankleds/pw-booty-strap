import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

// Generates one awkward schema once, then checks the files by compiling and running them.
// Generation runs in `node` rather than in this Bun process, because Node is what most users have.

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
/** The compiler's script, run through Node because the `.bin` shims differ between systems. */
const TSC = join(REPO, 'node_modules/typescript/bin/tsc');
/** The generator as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('generate.ts', import.meta.url).href;
const RUNNER = `import(process.argv[1]).then(async ({ generateApis }) => {
    const result = await generateApis(JSON.parse(process.argv[2]), { cwd: process.argv[3], offline: true });
    process.stdout.write(JSON.stringify(result));
});`;
/** One pet as a server sends it. */
const PET = {
    id: 10,
    name: 'Rex',
    serial: 3,
    tagIds: [1, 2],
    owner: { id: 7, rank: null },
    bornAt: '2026-01-01T10:00:00+00:00',
};

/** The parts of a generated schema that the tests use. */
const SCHEMA_SHAPE = z.object({
    parse: z.function({ input: [z.unknown()], output: z.unknown() }),
    safeParse: z.function({ input: [z.unknown()], output: z.object({ success: z.boolean() }) }),
});
const ZOD_MODULE = z.object({ zPet: SCHEMA_SHAPE });
const SDK_MODULE = z.object({
    listPets: z.function({ input: [z.unknown()], output: z.promise(z.unknown()) }),
});

let project = '';
let warnings: readonly string[] = [];

/** Reads a generated file. */
async function output(path: string): Promise<string> {
    return readFile(join(project, 'tests/api', path), 'utf8');
}

/** Calls `listPets` with a query and returns the query string that it sends. */
async function sentQuery(query: unknown): Promise<string> {
    const { listPets } = SDK_MODULE.parse(
        await import(join(project, 'tests/api/pets/generated/sdk.gen.ts')),
    );
    let sent = '';
    await listPets({
        query,
        baseUrl: 'http://x.test',
        fetch: async (request: Request) => {
            sent = decodeURIComponent(new URL(request.url).search);
            return Promise.resolve(Response.json([]));
        },
    });
    return sent;
}

/**
 * Compiles the generated project as a strict consumer that has not allowed `.ts` imports. Problems
 * in other packages and in this package's own source, which a consumer never compiles, are ignored.
 */
async function problemsIn(skipLibCheck: boolean): Promise<string[]> {
    await writeFile(
        join(project, 'tsconfig.json'),
        JSON.stringify({
            compilerOptions: {
                target: 'ES2023',
                lib: ['ES2023', 'DOM', 'DOM.Iterable'],
                module: 'NodeNext',
                moduleResolution: 'NodeNext',
                types: ['node'],
                verbatimModuleSyntax: true,
                isolatedModules: true,
                skipLibCheck,
                noEmit: true,
                strict: true,
                noUncheckedIndexedAccess: true,
                exactOptionalPropertyTypes: true,
                noImplicitOverride: true,
                noImplicitReturns: true,
                noUnusedLocals: true,
                noUnusedParameters: true,
                noPropertyAccessFromIndexSignature: true,
                paths: {
                    'pw-booty-strap': [join(REPO, 'src/index.ts')],
                    'pw-booty-strap/api': [join(REPO, 'src/api/index.ts')],
                    'pw-booty-strap/auth': [join(REPO, 'src/auth/index.ts')],
                },
            },
            include: ['tests'],
        }),
    );
    const { stdout, status } = spawnSync('node', [TSC, '-p', project, '--pretty', 'false'], {
        encoding: 'utf8',
        cwd: project,
    });
    expect(status).not.toBeNull();
    return stdout
        .split('\n')
        .filter((line) => line.startsWith('tests/') || line.startsWith('error '));
}

beforeAll(async () => {
    // The compiler prints paths relative to the real folder, which macOS reaches through a link.
    project = await realpath(await mkdtemp(join(tmpdir(), 'pb-awkward-')));
    // A junction needs no privilege on Windows. Elsewhere the type is ignored.
    await symlink(join(REPO, 'node_modules'), join(project, 'node_modules'), 'junction');
    await writeFile(join(project, 'package.json'), '{ "type": "module" }');
    await mkdir(join(project, 'tests/auth'), { recursive: true });
    await writeFile(
        join(project, 'tests/auth/identities.ts'),
        "import { defineIdentities, staticToken } from 'pw-booty-strap/auth';\n" +
            "export const IDENTITIES = defineIdentities({ admin: { token: staticToken('t') } });\n",
    );
    const schema = join(REPO, 'tests/api/fixtures/awkward-spec.yaml');
    const apiOptions = { cleanUp: true, generateTests: true };
    const config = { apiOptions, api: { pets: { schema } } };
    const run = spawnSync('node', ['-e', RUNNER, ENTRY, JSON.stringify(config), project], {
        encoding: 'utf8',
    });
    if (run.status !== 0) {
        throw new Error(`generation failed:\n${run.stderr}`);
    }
    ({ warnings } = z.object({ warnings: z.array(z.string()) }).parse(JSON.parse(run.stdout)));
    // Call types that must hold: numbers for ids, and the bundled client's own types intact.
    await writeFile(
        join(project, 'tests/use.ts'),
        "import { getPhoto, listPets } from './api/pets/generated/sdk.gen.js';\n" +
            "import type { TPet } from './api/pets/generated/types.gen.js';\n" +
            "import { REGISTRY } from './api/index.js';\n" +
            'export const ID: number = {} as TPet["id"];\n' +
            'export const SLUG: "pets" = REGISTRY.pets.slug;\n' +
            'export async function use(): Promise<TPet[] | undefined> {\n' +
            "    const { data, response } = await listPets({ query: { id: 1, ids: [1, 2], where: { name: 'a' } } });\n" +
            '    const status: number | undefined = response?.status;\n' +
            '    // @ts-expect-error -- an id is a number\n' +
            "    await listPets({ query: { id: 'x' } });\n" +
            '    // @ts-expect-error -- the client is typed, not any\n' +
            '    await listPets({ nonsense: status });\n' +
            "    await getPhoto({ path: { petId: 'a' } });\n" +
            '    // @ts-expect-error -- the path has a parameter, although the schema does not describe it\n' +
            '    await getPhoto({});\n' +
            '    return data;\n' +
            '}\n',
    );
}, 120_000);

afterAll(async () => {
    await removeFolder(project);
});

describe('a schema that hey-api mistranslates', () => {
    test('type-checks for a strict consumer without allowImportingTsExtensions', async () => {
        expect(await problemsIn(true)).toEqual([]);
        expect(await problemsIn(false)).toEqual([]);
    }, 120_000);

    test('imports every generated file as .js', async () => {
        const files = await readdir(join(project, 'tests/api'), { recursive: true });
        const sources = files.filter((file) => file.endsWith('.ts'));
        expect(sources.length).toBeGreaterThan(5);
        for (const file of sources) {
            expect(await output(file)).not.toMatch(/from ['"]\.[^'"]*\.ts['"]/u);
        }
        const registry = await output('index.ts');
        expect(registry).toContain("import { PETS_API } from './pets/index.js';");
        expect(registry).toContain("import { IDENTITIES } from '../auth/identities.js';");
        expect(await output('pets/index.ts')).toContain("import { AUTH } from './auth.js';");
    });

    test('keeps the bundled client as unchecked sources, and checks what the schema produced', async () => {
        for (const file of ['client/index.ts', 'client/client.gen.ts', 'core/utils.gen.ts']) {
            expect(await output(`pets/generated/${file}`)).toStartWith('// @ts-nocheck\n');
        }
        for (const file of ['sdk', 'types', 'zod', 'client']) {
            expect(await output(`pets/generated/${file}.gen.ts`)).not.toContain('@ts-nocheck');
        }
    });

    test('writes tests that compile with the rest, and the file for the values once', async () => {
        const folder = join(project, 'tests/generated/api/pets');
        const tests = await readdir(folder, { recursive: true });
        expect(tests).toContain('data.ts');
        expect(tests.filter((file) => file.endsWith('.spec.ts'))).not.toEqual([]);
        expect(await output('pets/test-data.ts')).toStartWith('// Created once');
    });

    test('generates no mock defaults', () => {
        expect(existsSync(join(project, 'tests/api/pets/mocks.ts'))).toBe(false);
    });

    test('never lets text from the schema out of a comment', async () => {
        const transpiler = new Bun.Transpiler({ loader: 'ts', minifyWhitespace: true });
        for (const file of ['sdk.gen.ts', 'types.gen.ts', 'zod.gen.ts', 'client.gen.ts']) {
            const source = await output(`pets/generated/${file}`);
            expect(transpiler.transformSync(source)).not.toContain('throw new Error');
        }
        // The text is still there to read.
        for (const text of ['split', 'cr', 'ls', 'ps']) {
            expect(await output('pets/generated/types.gen.ts')).toContain(`new Error('${text}')`);
        }
        expect(await output('pets/generated/sdk.gen.ts')).toContain('throw new Error("summary")');
    });

    test('never runs code from a pattern, which stays a pattern', async () => {
        const { zPet } = ZOD_MODULE.parse(
            await import(join(project, 'tests/api/pets/generated/zod.gen.ts')),
        );
        expect(globalThis).not.toHaveProperty('patternRan');
        expect(zPet.safeParse({ ...PET, code: 'x' }).success).toBe(false);
        const code = String.raw`a\/.source;globalThis.patternRan=true;/`;
        expect(zPet.safeParse({ ...PET, code }).success).toBe(true);
    });

    test('returns 64-bit integers as numbers, everywhere', async () => {
        const { zPet } = ZOD_MODULE.parse(
            await import(join(project, 'tests/api/pets/generated/zod.gen.ts')),
        );
        expect(zPet.parse(PET)).toEqual(PET);
        expect(zPet.safeParse({ ...PET, id: 1.5 }).success).toBe(false);
        expect(zPet.safeParse({ ...PET, serial: -1 }).success).toBe(false);
        expect(zPet.safeParse({ ...PET, folder: '/pets/rex' }).success).toBe(true);
        expect(zPet.safeParse({ ...PET, folder: '/pets/rex/toys' }).success).toBe(false);
        expect(zPet.safeParse({ ...PET, tagIds: [0] }).success).toBe(false);
        expect(await output('pets/generated/zod.gen.ts')).not.toMatch(/bigint/iu);
    });

    test('accepts any whole 64-bit integer, although JSON.parse has rounded it', async () => {
        const { zPet } = ZOD_MODULE.parse(
            await import(join(project, 'tests/api/pets/generated/zod.gen.ts')),
        );
        const accepts = (json: string): boolean =>
            zPet.safeParse({ ...PET, ...z.record(z.string(), z.unknown()).parse(JSON.parse(json)) })
                .success;
        for (const value of ['9007199254740993', '1234567890123456789', '-9223372036854775808']) {
            expect(accepts(`{ "id": ${value} }`)).toBe(true);
            expect(accepts(`{ "sequence": ${value} }`)).toBe(true);
            expect(accepts(`{ "owner": { "id": ${value}, "rank": ${value} } }`)).toBe(true);
        }
        expect(accepts('{ "serial": 18446744073709551615 }')).toBe(true);
        expect(accepts('{ "sequence": 1e30 }')).toBe(false);
        expect(accepts('{ "owner": { "id": 1, "rank": 1.5 } }')).toBe(false);
        expect(accepts('{ "level": 2, "version": 4 }')).toBe(true);
        expect(accepts('{ "level": 3 }')).toBe(false);
        expect(accepts('{ "version": 5 }')).toBe(false);
        // A plain integer keeps the stricter check.
        expect(accepts('{ "count": 9007199254740993 }')).toBe(false);
    });

    test('accepts a date-time with an offset or in UTC, and nothing that is not one', async () => {
        const { zPet } = ZOD_MODULE.parse(
            await import(join(project, 'tests/api/pets/generated/zod.gen.ts')),
        );
        const accepts = (bornAt: string): boolean => zPet.safeParse({ ...PET, bornAt }).success;
        expect(accepts('2026-01-01T10:00:00Z')).toBe(true);
        expect(accepts('2026-01-01T10:00:00.123+05:30')).toBe(true);
        expect(accepts('2026-01-01')).toBe(false);
        expect(accepts('2026-13-01T10:00:00Z')).toBe(false);
        expect(accepts('soon')).toBe(false);
    });

    test('accepts a file wherever the types ask for one, and still accepts text', async () => {
        const { zSavePhotoBody } = z
            .object({ zSavePhotoBody: SCHEMA_SHAPE })
            .parse(await import(join(project, 'tests/api/pets/generated/zod.gen.ts')));
        const accepts = (body: object): boolean => zSavePhotoBody.safeParse(body).success;
        const file = new File(['x'], 'x.png');
        expect(accepts({ file, scan: new Blob(['x']) })).toBe(true);
        expect(accepts({ file: 'text' })).toBe(true);
        expect(accepts({ file: 1 })).toBe(false);
        expect(accepts({ file, caption: file })).toBe(false);
        expect(accepts({})).toBe(false);
    });

    test('sends a deepObject array as repeated parameters, with a warning', async () => {
        expect(await sentQuery({ id: 1, ids: [1, 2], where: { name: 'Rex' } })).toBe(
            '?id=1&ids=1&ids=2&where[name]=Rex',
        );
        expect(warnings.join('\n')).toContain('GET /pets');
        expect(warnings.join('\n')).toContain('"ids"');
    });

    test('warns about a path parameter that the schema does not describe', () => {
        for (const method of ['GET', 'DELETE']) {
            expect(warnings.join('\n')).toContain(
                `${method} /pets/{petId}/photo does not describe "petId"`,
            );
        }
    });
});
