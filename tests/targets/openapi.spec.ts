import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateApis } from '../../src/api/generate/generate.ts';
import { loadSpec } from '../../src/api/generate/spec/load.ts';
import { cachedFilePath } from './harness/cache.ts';
import { TARGETS, type ITarget } from './harness/manifest/index.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

const REPOSITORY_ROOT = fileURLToPath(new URL('../..', import.meta.url));

interface IDocumentCase {
    readonly slug: string;
    readonly target: ITarget;
    readonly file: string;
    readonly openapi: string;
    /** Operation ids spot-checked in the loaded document and the generated wrapper. */
    readonly operations: readonly string[];
    readonly operationCount: number;
}

const DOCUMENTS: readonly IDocumentCase[] = [
    {
        slug: 'realworld',
        target: TARGETS.realworld,
        file: 'specs/api/openapi.yml',
        openapi: '3.1.0',
        operations: ['Login', 'CreateUser', 'GetArticles', 'CreateArticle', 'DeleteArticleComment'],
        operationCount: 19,
    },
    {
        slug: 'petstore',
        target: TARGETS.petstore,
        file: 'src/main/resources/openapi.yaml',
        openapi: '3.0.4',
        operations: ['addPet', 'findPetsByStatus', 'getPetById', 'placeOrder', 'loginUser'],
        operationCount: 19,
    },
];

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** Lists the `operationId` of every operation in a loaded OpenAPI document. */
function operationIds(document: Record<string, unknown>): string[] {
    const paths = document['paths'];
    if (typeof paths !== 'object' || paths === null) {
        return [];
    }
    return Object.values(paths).flatMap((item: unknown) =>
        typeof item !== 'object' || item === null
            ? []
            : Object.entries(item).flatMap(([method, operation]: [string, unknown]) =>
                  HTTP_METHODS.includes(method) &&
                  typeof operation === 'object' &&
                  operation !== null &&
                  'operationId' in operation &&
                  typeof operation.operationId === 'string'
                      ? [operation.operationId]
                      : [],
              ),
    );
}

let project = '';

test.beforeAll(async () => {
    project = await mkdtemp(path.join(tmpdir(), 'pb-targets-openapi-'));
    // The generated code resolves its dependencies from the repository's node_modules.
    // A junction needs no privilege on Windows. Elsewhere the type is ignored.
    await symlink(
        path.join(REPOSITORY_ROOT, 'node_modules'),
        path.join(project, 'node_modules'),
        'junction',
    );
    await writeFile(path.join(project, 'package.json'), '{ "type": "module" }');
});

test.afterAll(async () => {
    await removeFolder(project);
});

for (const { slug, target, file, openapi, operations, operationCount } of DOCUMENTS) {
    const schema = cachedFilePath(target, file);

    test.describe(`${slug} OpenAPI document (${target.source})`, () => {
        test('loadSpec reads the pinned document and finds its operations', async () => {
            const loaded = await loadSpec(slug, schema, { cwd: project, offline: true });

            expect(loaded.document['openapi']).toBe(openapi);
            expect(loaded.warnings).toEqual([]);
            const ids = operationIds(loaded.document);
            expect(ids).toHaveLength(operationCount);
            expect(ids).toEqual(expect.arrayContaining([...operations]));
        });

        test('the generator succeeds and emits a typed client for every operation', async () => {
            const { document } = await loadSpec(slug, schema, { cwd: project, offline: true });
            const result = await generateApis(
                {
                    apiOptions: { output: 'api' },
                    api: { [slug]: { schema, baseUrl: 'http://127.0.0.1:1' } },
                },
                { cwd: project, offline: true },
            );

            expect(result.written).toContain(path.join('api', slug, 'index.ts'));
            expect(result.written).toContain(path.join('api', 'index.ts'));
            const wrapper = await readFile(path.join(project, 'api', slug, 'index.ts'), 'utf8');
            for (const operation of operationIds(document)) {
                expect(wrapper.toLowerCase()).toContain(operation.toLowerCase());
            }
            expect(wrapper).toContain("baseUrl: 'http://127.0.0.1:1'");
            expect(existsSync(path.join(project, 'api', slug, 'generated', 'types.gen.ts'))).toBe(
                true,
            );
        });
    });
}
