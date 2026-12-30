import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

// Generation runs in `node` rather than in this Bun process, because Node is what most users have.

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
/** The compiler's script, run through Node because the `.bin` shims differ between systems. */
const TSC = join(REPO, 'node_modules/typescript/bin/tsc');
const FIXTURES = join(REPO, 'tests/api/fixtures');
/** The generator as a URL, because Node cannot import an absolute Windows path. */
const ENTRY = new URL('generate.ts', import.meta.url).href;
const RESULT_SCHEMA = z.object({
    written: z.array(z.string()),
    deleted: z.array(z.string()),
    warnings: z.array(z.string()),
});
const RUNNER = `import(process.argv[1]).then(async ({ generateApis }) => {
    const result = await generateApis(JSON.parse(process.argv[2]), { cwd: process.argv[3], offline: true, testDir: process.argv[4] });
    process.stdout.write(JSON.stringify(result));
});`;

let project = '';

/** Runs the generator under Node and returns its result. */
function generate(config: unknown, testDir = 'tests'): z.infer<typeof RESULT_SCHEMA> {
    const run = spawnSync('node', ['-e', RUNNER, ENTRY, JSON.stringify(config), project, testDir], {
        encoding: 'utf8',
    });
    if (run.status !== 0) {
        throw new Error(`generation failed:\n${run.stderr}`);
    }
    return RESULT_SCHEMA.parse(JSON.parse(run.stdout));
}

/** Type-checks generated files under the strict settings a project may use. */
async function expectTypeChecks(files: readonly string[]): Promise<void> {
    await writeFile(
        join(project, 'tsconfig.json'),
        JSON.stringify({
            compilerOptions: {
                target: 'ES2023',
                lib: ['ES2023', 'DOM'],
                module: 'NodeNext',
                moduleResolution: 'NodeNext',
                types: ['node'],
                // Only for this package's own source, which `paths` points at.
                allowImportingTsExtensions: true,
                verbatimModuleSyntax: true,
                isolatedModules: true,
                skipLibCheck: true,
                noEmit: true,
                strict: true,
                noUncheckedIndexedAccess: true,
                exactOptionalPropertyTypes: true,
                noImplicitOverride: true,
                noImplicitReturns: true,
                noFallthroughCasesInSwitch: true,
                noUnusedLocals: true,
                noUnusedParameters: true,
                noPropertyAccessFromIndexSignature: true,
                useUnknownInCatchVariables: true,
                paths: {
                    'pw-booty-strap': [join(REPO, 'src/index.ts')],
                    'pw-booty-strap/api': [join(REPO, 'src/api/index.ts')],
                    'pw-booty-strap/auth': [join(REPO, 'src/auth/index.ts')],
                },
            },
            files,
        }),
    );
    const tsc = spawnSync('node', [TSC, '-p', project], { encoding: 'utf8' });
    expect(tsc.stdout).toBe('');
    expect(tsc.status).toBe(0);
}

beforeAll(async () => {
    project = await mkdtemp(join(tmpdir(), 'pb-generate-'));
    // A junction needs no privilege on Windows. Elsewhere the type is ignored.
    await symlink(join(REPO, 'node_modules'), join(project, 'node_modules'), 'junction');
    await writeFile(join(project, 'package.json'), '{ "type": "module" }');
});

afterAll(async () => {
    await removeFolder(project);
});

describe('generateApis', () => {
    const config = {
        api: {
            swagger2: { schema: join(FIXTURES, 'swagger2.json') },
            oas30: { schema: join(FIXTURES, 'openapi30.yaml'), baseUrl: 'http://localhost:4000' },
            oas31: { schema: [join(FIXTURES, 'v31/openapi.yaml')], requireResponseFields: true },
            oas32: { schema: join(FIXTURES, 'v32/openapi.yaml') },
        },
    };

    // The first three tests write to the default folder. The others each have a folder of their own.
    beforeEach(async () => {
        await removeFolder(join(project, 'tests/api'));
    });

    test('generates every spec family and the result type-checks under the strict settings', async () => {
        const result = generate(config);
        expect(result.written).toContain(join('tests', 'api', 'index.ts'));
        const slugs = ['swagger2', 'oas30', 'oas31', 'oas32'];
        for (const slug of slugs) {
            for (const file of ['index.ts', 'auth.ts', 'generated/']) {
                expect(result.written).toContain(join('tests', 'api', slug, file));
            }
        }
        const oas30 = await readFile(join(project, 'tests/api/oas30/index.ts'), 'utf8');
        expect(oas30).toContain("baseUrl: 'http://localhost:4000'");
        expect(oas30).toContain('export type TUserResponse<');
        const swagger2 = await readFile(join(project, 'tests/api/swagger2/index.ts'), 'utf8');
        expect(swagger2).toContain("baseUrl: 'http://127.0.0.1'");
        const oas32 = await readFile(
            join(project, 'tests/api/oas32/generated/types.gen.ts'),
            'utf8',
        );
        expect(oas32).toMatch(/export type TAddBookRequest = \{\s+body: TBookWritable;/u);

        await expectTypeChecks([
            'tests/api/index.ts',
            ...slugs.flatMap((slug) =>
                ['index', 'auth'].map((file) => `tests/api/${slug}/${file}.ts`),
            ),
        ]);
    }, 120_000);

    test('a second run writes nothing, and create-once files survive edits', async () => {
        generate(config);
        const auth = join(project, 'tests/api/oas30/auth.ts');
        await writeFile(auth, '// mine\n');
        const again = generate(config);
        expect(await readFile(auth, 'utf8')).toBe('// mine\n');
        expect(again.written).toEqual([]);
        expect(again.written.filter((path) => !path.includes('generated'))).toEqual([]);
    }, 120_000);

    test('leaves a registry the user wrote alone, with a warning', async () => {
        const registry = join(project, 'tests/api/index.ts');
        await mkdir(dirname(registry), { recursive: true });
        await writeFile(registry, "// the user's\n");
        const result = generate(config);
        expect(await readFile(registry, 'utf8')).toBe("// the user's\n");
        expect(result.warnings.join('\n')).toContain('not generated by pw-booty-strap');
    }, 120_000);

    test('imports the identities file into the registry, and the result type-checks', async () => {
        const identities = join(project, 'tests/auth/identities.ts');
        await mkdir(dirname(identities), { recursive: true });
        await writeFile(
            identities,
            "import { defineIdentities, staticToken } from 'pw-booty-strap/auth';\n" +
                "export const IDENTITIES = defineIdentities({ admin: { token: staticToken('t') } });\n",
        );
        const idConfig = {
            apiOptions: { output: 'tests/idapi' },
            api: { oas30: config.api.oas30 },
        };
        generate(idConfig);
        const registry = await readFile(join(project, 'tests/idapi/index.ts'), 'utf8');
        expect(registry).toContain("import { IDENTITIES } from '../auth/identities.js';");
        expect(registry).toContain('createApiTest(REGISTRY, { identities: IDENTITIES })');
        const auth = await readFile(join(project, 'tests/idapi/oas30/auth.ts'), 'utf8');
        expect(auth).toContain(
            "BearerAuth: async ({ identity }) =>\n        (await tokenFor(identity, 'oas30')) ?? process.env['OAS30_BEARER_AUTH'] ?? '',",
        );
        await expectTypeChecks(['tests/idapi/index.ts', 'tests/idapi/oas30/auth.ts']);
        // Without the file, the registry is back to the plain form.
        await rm(identities);
        generate(idConfig);
        const plain = await readFile(join(project, 'tests/idapi/index.ts'), 'utf8');
        expect(plain).not.toContain('IDENTITIES');
        expect(plain).toContain('createApiTest(REGISTRY);');
    }, 180_000);

    test('downloads a private schema as an identity, under Node', async () => {
        const schema = await readFile(join(FIXTURES, 'swagger2.json'), 'utf8');
        const sent: (string | undefined)[] = [];
        const server = createServer(({ headers }, response) => {
            sent.push(headers.authorization);
            response.statusCode = headers.authorization === 'Bearer schema-token' ? 200 : 401;
            response.end(response.statusCode === 200 ? schema : '{}');
        });
        await once(server.listen(0, '127.0.0.1'), 'listening');
        const address = server.address();
        const port = typeof address === 'object' ? (address?.port ?? 0) : 0;
        await mkdir(join(project, 'private'), { recursive: true });
        await writeFile(
            join(project, 'private/identities.ts'),
            // Not the index: Node cannot load all of this package's source before it is built.
            `import { defineIdentities } from '${new URL('../../auth/define.ts', import.meta.url).href}';\n` +
                `import { staticToken } from '${new URL('../../auth/providers/simple/static-token.ts', import.meta.url).href}';\n` +
                "export const IDENTITIES = defineIdentities({ admin: { token: staticToken('schema-token') } });\n",
        );
        const settings = {
            apiOptions: { output: 'private/api', identities: 'private/identities.ts' },
            api: {
                shop: {
                    schema: {
                        url: `http://127.0.0.1:${String(port)}/openapi.json`,
                        identity: 'admin',
                    },
                },
            },
        };
        try {
            // Not `spawnSync`, which would keep the server above from answering.
            const run = Bun.spawn(
                [
                    'node',
                    '-e',
                    RUNNER.replace('offline: true', 'offline: false'),
                    ENTRY,
                    JSON.stringify(settings),
                    project,
                    'tests',
                ],
                { stdout: 'pipe', stderr: 'pipe' },
            );
            const [output, errors] = await Promise.all([
                new Response(run.stdout).text(),
                new Response(run.stderr).text(),
                run.exited,
            ]);
            expect(errors).not.toContain('Error');
            const { written } = RESULT_SCHEMA.parse(JSON.parse(output));
            expect(written).toContain('docs/api-schema/snapshots/shop.json');
            expect(written).toContain(join('private', 'api', 'shop', 'index.ts'));
            expect(sent).toEqual(['Bearer schema-token']);
        } finally {
            server.close();
        }
    }, 120_000);

    test('stops before it changes anything when the identities file in the settings is missing', async () => {
        const apiOptions = { output: 'typo/api', cleanUp: true, generateTests: true };
        const settings = { api: { oas30: config.api.oas30 } };
        const identities = join(project, 'typo/people.ts');
        await mkdir(dirname(identities));
        await writeFile(identities, 'export const IDENTITIES = {};\n');
        generate(
            { ...settings, apiOptions: { ...apiOptions, identities: 'typo/people.ts' } },
            'typo',
        );
        const filesNow = async (): Promise<readonly string[]> =>
            (await readdir(join(project, 'typo'), { recursive: true })).toSorted();
        const before = await filesNow();
        expect(before.join('\n')).toContain('permissions.spec.ts');

        expect(() =>
            generate(
                { ...settings, apiOptions: { ...apiOptions, identities: 'typo/poeple.ts' } },
                'typo',
            ),
        ).toThrow('There is no identities file at typo/poeple.ts.');

        expect(await filesNow()).toEqual(before);
    }, 120_000);

    test('reports an invalid schema clearly', () => {
        expect(() =>
            generate({ api: { bad: { schema: join(FIXTURES, 'users-wrapper.ts') } } }),
        ).toThrow(/generation failed/u);
    }, 60_000);

    test('a crash in hey-api gives its reason and leaves no log file behind', async () => {
        const folder = await mkdtemp(join(tmpdir(), 'pb-crash-'));
        try {
            await writeFile(join(folder, 'file'), '');
            const document = {
                openapi: '3.0.3',
                info: { title: 'Crash', version: '1.0.0' },
                paths: { '/ping': { get: { responses: { '200': { description: 'ok' } } } } },
            };
            // A folder cannot be created below a file, so writing the output fails.
            const script = `import(process.argv[1])
                .then(({ runHeyApi }) => runHeyApi(JSON.parse(process.argv[2]), process.argv[3]))
                .catch((error) => { process.stdout.write(error.message); });`;
            const { stdout } = spawnSync(
                'node',
                [
                    '-e',
                    script,
                    new URL('hey-api/run-hey-api.ts', import.meta.url).href,
                    JSON.stringify(document),
                    join(folder, 'file', 'generated'),
                ],
                { cwd: folder, encoding: 'utf8' },
            );
            expect(stdout).toMatch(/^Could not generate the API client: \S/u);
            expect(await readdir(folder)).toEqual(['file']);
        } finally {
            await removeFolder(folder);
        }
    }, 60_000);

    test('keeps wrapper and SDK in step for $ref path items, reserved ids and clashing names', async () => {
        const response = {
            '200': {
                description: 'ok',
                content: {
                    'application/json': {
                        schema: { type: 'object', properties: { x: { type: 'string' } } },
                    },
                },
            },
        };
        const idParameter = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
        const spec = join(project, 'edge-spec.json');
        await writeFile(
            spec,
            JSON.stringify({
                openapi: '3.1.0',
                info: { title: 'edge', version: '1' },
                paths: {
                    '/users': { $ref: '#/components/pathItems/Users' },
                    '/people': { $ref: '#/components/pathItems/Users' },
                    '/things/{id}': {
                        get: {
                            operationId: 'user',
                            parameters: [idParameter],
                            responses: response,
                        },
                        delete: {
                            operationId: 'delete',
                            parameters: [idParameter],
                            responses: response,
                        },
                    },
                },
                components: {
                    pathItems: {
                        Users: { get: { operationId: 'listUsers', responses: response } },
                    },
                },
            }),
        );
        generate({ apiOptions: { output: 'edge-out' }, api: { edge: { schema: spec } } });
        const wrapper = await readFile(join(project, 'edge-out/edge/index.ts'), 'utf8');
        expect(wrapper).toContain('listUsers:');
        expect(wrapper).toContain('listUsers2:');
        expect(wrapper).toContain('delete: SDK.delete_,');
        expect(wrapper).toContain('TUserResponse as TUserResponseOp');
        await expectTypeChecks(['edge-out/index.ts', 'edge-out/edge/index.ts']);
    }, 120_000);

    test('names every operation as its own id says, whatever letters and digits it is made of', async () => {
        const content = {
            'application/json': {
                schema: { type: 'object', properties: { x: { type: 'string' } } },
            },
        };
        const operation = {
            requestBody: { content },
            responses: { '200': { description: 'ok', content } },
        };
        // The id that each route or `operationId` gets, by shape.
        const routes = {
            '/a/b': 'postAB',
            '/b/nPwned1': 'postBNPwned1',
            '/x/users': 'postXUsers',
            '/users/{x}/y': 'postUsersByXY',
            '/a1/b': 'postA1B',
            '/v1/a2b': 'postV1A2b',
            '/users/2fa': 'postUsers2fa',
        };
        const given = {
            x: 'x',
            a_b_c: 'aBC',
            get_2fa: 'get2fa',
            list_v1_b: 'listV1B',
            '1a': 'op1a',
            ab1cd2: 'ab1cd2',
            getURL: 'getUrl',
            delete: 'delete',
        };
        const spec = join(project, 'names-spec.json');
        await writeFile(
            spec,
            JSON.stringify({
                openapi: '3.0.3',
                info: { title: 'names', version: '1' },
                servers: [{ url: 'http://localhost:1' }],
                paths: {
                    ...Object.fromEntries(
                        Object.keys(routes).map((path) => [path, { post: operation }]),
                    ),
                    ...Object.fromEntries(
                        Object.keys(given).map((operationId, index) => [
                            `/given/${String(index)}`,
                            { post: { ...operation, operationId } },
                        ]),
                    ),
                },
            }),
        );
        generate({ apiOptions: { output: 'names-out' }, api: { names: { schema: spec } } });
        const wrapper = await readFile(join(project, 'names-out/names/index.ts'), 'utf8');
        const types = await readFile(
            join(project, 'names-out/names/generated/types.gen.ts'),
            'utf8',
        );
        const zod = await readFile(join(project, 'names-out/names/generated/zod.gen.ts'), 'utf8');
        const sdk = await readFile(join(project, 'names-out/names/generated/sdk.gen.ts'), 'utf8');
        for (const id of [...Object.values(routes), ...Object.values(given)]) {
            const name = id.charAt(0).toUpperCase() + id.slice(1);
            expect(wrapper).toContain(
                `    ${id}: { request: T${name}Request; response: T${name}Response;`,
            );
            expect(types).toContain(`export type T${name}Request = `);
            expect(types).toContain(`export type T${name}Response = `);
            expect(zod).toContain(`export const z${name}Response = `);
            expect(sdk).toMatch(new RegExp(`^export const ${id}_? = `, 'mu'));
        }
        await expectTypeChecks(['names-out/index.ts', 'names-out/names/index.ts']);
    }, 120_000);

    test('generates an API that has nothing to validate, and warns when it has no operations', async () => {
        const ok = { responses: { '200': { description: 'ok' } } };
        const schemaOf = async (slug: string, paths: unknown): Promise<{ schema: string }> => {
            const schema = join(project, `${slug}-spec.json`);
            const info = { title: slug, version: '1' };
            const servers = [{ url: 'http://localhost:1' }];
            await writeFile(schema, JSON.stringify({ openapi: '3.0.3', info, servers, paths }));
            return { schema };
        };
        const { warnings } = generate({
            apiOptions: { output: 'bare-out' },
            api: {
                plain: await schemaOf('plain', {
                    '/ping': { get: { operationId: 'ping', ...ok } },
                }),
                empty: await schemaOf('empty', {}),
            },
        });
        expect(warnings).toEqual([
            'empty: the spec has no operations, so its client has no methods. Check the schema file.',
        ]);
        // hey-api writes no schemas here. If it starts to, this test no longer covers their absence.
        expect(existsSync(join(project, 'bare-out/plain/generated/zod.gen.ts'))).toBe(false);
        await writeFile(
            join(project, 'bare-out/use.ts'),
            "import type { APIRequestContext } from '@playwright/test';\n" +
                "import { createApiClient } from 'pw-booty-strap/api';\n" +
                "import { PLAIN_API } from './plain/index.ts';\n" +
                'export const ping = async (request: APIRequestContext): Promise<unknown> =>\n' +
                "    createApiClient(PLAIN_API, request).endpoint('/ping').get();\n",
        );
        await expectTypeChecks(['bare-out/index.ts', 'bare-out/use.ts']);
    }, 120_000);

    test('writes strict tests for every spec family, and changes only what is its own', async () => {
        const apiOptions = { output: 'crud/api', cleanUp: true, generateTests: true };
        const crud = { ...config, apiOptions };
        const testDir = 'crud';
        const folder = join(project, 'crud/generated/api');
        const { written } = generate(crud, testDir);
        const slugs = Object.keys(config.api);
        expect((await readdir(folder)).toSorted()).toEqual(slugs.toSorted());
        for (const slug of slugs) {
            expect(written).toContain(join('crud/api', slug, 'test-data.ts'));
            expect(written).toContain(join('crud/generated/api', slug, 'data.ts'));
        }
        const files = await readdir(folder, { recursive: true });
        await expectTypeChecks([
            'crud/api/clean-up.ts',
            ...files
                .filter((file) => file.endsWith('.ts'))
                .map((file) => join('crud/generated/api', file)),
        ]);

        // A second run changes nothing. The user's values stay, and so do files of their own.
        const values = join(project, 'crud/api/oas30/test-data.ts');
        await writeFile(values, '// mine\n');
        const own = join(folder, 'oas30/own.spec.ts');
        await writeFile(own, '// mine\n');
        await writeFile(
            join(folder, 'oas30/gone.spec.ts'),
            await readFile(join(folder, 'oas30/data.ts')),
        );
        const again = generate(crud, testDir);
        expect(
            again.written.filter(
                (path) => !path.includes(`generated${sep}`) || path.includes('.ts'),
            ),
        ).toEqual([]);
        expect(again.deleted).toEqual([join('crud/generated/api/oas30/gone.spec.ts')]);
        expect(await readFile(values, 'utf8')).toBe('// mine\n');
        expect(existsSync(own)).toBe(true);

        // An API that opts out loses its generated tests, and nothing else.
        const oas31 = { ...config.api.oas31, generateTests: false };
        generate({ apiOptions, api: { ...config.api, oas31 } }, testDir);
        expect(existsSync(join(folder, 'oas31'))).toBe(false);
        expect(existsSync(join(project, 'crud/api/oas31/test-data.ts'))).toBe(true);
    }, 180_000);

    test('leaves out the kinds of tests that are turned off, for every API and for one', async () => {
        const apiOptions = {
            output: 'kinds/api',
            cleanUp: true,
            generateTests: { brokenValues: false, limits: false, unknownId: false },
        };
        const api = {
            oas30: config.api.oas30,
            oas31: { ...config.api.oas31, generateTests: { brokenValues: true } },
        };
        generate({ apiOptions, api }, 'kinds');
        const folder = join(project, 'kinds/generated/api');
        const files = (await readdir(folder, { recursive: true })).filter((f) => f.endsWith('.ts'));
        const textOf = async (slug: string): Promise<string> =>
            (
                await Promise.all(
                    files
                        .filter((file) => file.startsWith(slug))
                        .map(async (file) => readFile(join(folder, file), 'utf8')),
                )
            ).join('');
        const [first, second] = [await textOf('oas30'), await textOf('oas31')];
        expect(first).toContain(' creates ');
        expect(second).toContain(' creates ');
        expect(first + second).not.toMatch(/const ACCEPTED|with an unknown/u);
        expect(first).not.toContain('const BROKEN');
        expect(second).toContain('const BROKEN');
        await expectTypeChecks(files.map((file) => join('kinds/generated/api', file)));
    }, 180_000);

    test('writes nothing when the schema of a later API cannot be loaded', () => {
        const api = { oas30: config.api.oas30, bad: { schema: join(FIXTURES, 'none.json') } };
        expect(() => generate({ apiOptions: { output: 'partial/api' }, api })).toThrow(
            /generation failed/u,
        );
        expect(existsSync(join(project, 'partial'))).toBe(false);
    }, 60_000);

    test('removes its old tests when generateTests is turned off', async () => {
        const apiOptions = { output: 'off/api', cleanUp: true, generateTests: true };
        const api = { oas30: config.api.oas30 };
        const folder = join(project, 'off/generated/api');
        generate({ apiOptions, api }, 'off');
        await writeFile(join(folder, 'oas30/own.spec.ts'), '// mine\n');
        generate({ apiOptions: { ...apiOptions, generateTests: false }, api }, 'off');
        expect((await readdir(folder, { recursive: true })).toSorted()).toEqual([
            'oas30',
            join('oas30', 'own.spec.ts'),
        ]);
    }, 180_000);

    test('keeps the client of an API that was renamed, and says so', () => {
        const apiOptions = { output: 'renamed/api' };
        const before = { apiOptions, api: { before: config.api.oas30 } };
        const warnings = generate(before).warnings;
        expect(warnings).toHaveLength(2);
        expect(warnings.join('\n')).toContain('`BEFORE_BEARER_AUTH=` to .env.example');
        expect(generate(before).warnings).toEqual([]);
        expect(generate({ apiOptions, api: { after: config.api.oas30 } }).warnings.at(-1)).toBe(
            `${join('renamed/api', 'before')} belongs to an API that is no longer in the config. Move what you wrote there, then delete the folder.`,
        );
        expect(existsSync(join(project, 'renamed/api/before/generated'))).toBe(true);
    }, 120_000);

    test('writes the client and the tests of a GraphQL API', async () => {
        const schema = join(FIXTURES, 'library.graphql');
        const baseUrl = 'http://localhost:4000/graphql';
        const apiOptions = { output: 'graphql/api', cleanUp: true, generateTests: true };
        const settings = {
            apiOptions,
            api: { library: { schema, baseUrl }, archive: { schema, includeErrorBody: true } },
        };
        const first = generate(settings, 'graphql');

        expect(first.warnings.join('\n')).toContain(
            'archive: the schema does not give the address of the API; using http://localhost:3000/graphql. Set baseUrl.',
        );
        expect(first.warnings.join('\n')).not.toContain('library: the schema does not');
        await expectTypeChecks(first.written.filter((file) => file.endsWith('.ts')));

        // `test-data.ts` and `auth.ts` belong to the user, and nothing else changes.
        await writeFile(join(project, 'graphql/api/library/test-data.ts'), '// mine\n');
        expect(generate(settings, 'graphql')).toMatchObject({ written: [], deleted: [] });
    }, 120_000);

    test('refuses to write tests outside the project', () => {
        const apiOptions = { output: 'outside/api', cleanUp: true, generateTests: true };
        expect(() => generate({ ...config, apiOptions }, join('..', 'elsewhere'))).toThrow(
            /generation failed/u,
        );
        expect(existsSync(join(project, 'outside'))).toBe(false);
    }, 60_000);
});
