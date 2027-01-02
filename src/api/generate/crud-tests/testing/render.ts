// Renders the generated tests of a small API from its paths, the way that the generator does.

import type { IApiTestKinds, IRefusalStatuses } from '../../../../define-config.ts';
import { groupEndpoints } from '../../analyse/endpoints.ts';
import { normaliseSpec } from '../../analyse/normalise/index.ts';
import { operationShapes, listOperations } from '../../analyse/operations/index.ts';
import { SchemaReader } from '../../analyse/SchemaReader.ts';
import { TestDataEmitter, type ITestInput } from '../emit-data.ts';
import { endpointModels } from '../endpoint-models.ts';
import { emitSpecs } from '../specs/index.ts';

/** The paths of an OpenAPI document. */
export type TPaths = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/**
 * Describes the endpoints of an API.
 *
 * @param paths - Its paths.
 * @param identities - The import path of its identities, when the project has any.
 * @param refusals - The statuses that the config counts as a refusal.
 * @param kinds - The kinds of tests that the config leaves out.
 * @returns What its generated tests are rendered from.
 */
export function inputOf(
    paths: TPaths,
    identities?: string,
    refusals: IRefusalStatuses = {},
    kinds: IApiTestKinds = {},
): ITestInput {
    const options = { requireBodies: true, requireResponseFields: false, resources: {} };
    const { document } = normaliseSpec(
        { openapi: '3.1.0', info: { title: 'Shop', version: '1' }, paths },
        '3.1',
        options,
    );
    const operations = listOperations(document, '3.1');
    return {
        slug: 'shop',
        schemas: new SchemaReader(document),
        models: endpointModels({
            endpoints: groupEndpoints(document, '3.1', operations).endpoints,
            shapes: operationShapes(document, '3.1'),
            requestTypeOf: (id) => `T${id}Request`,
        }),
        writes: (kind) => kinds[kind] ?? true,
        refusals,
        testDataPath: 'tests/api/shop/test-data.ts',
        imports: {
            registry: '../../../../api/index.js',
            client: '../../../api/shop/index.js',
            types: '../../../../api/shop/generated/types.gen.js',
            testData: '../../../api/shop/test-data.js',
            identities,
        },
    };
}

/**
 * Renders the test files of one endpoint.
 *
 * @param paths - The paths of the API.
 * @param path - The endpoint.
 * @param identities - The import path of the identities, when the project has any.
 * @returns The content of each file, by name.
 */
export function filesOf(
    paths: TPaths,
    path: string,
    identities?: string,
): ReadonlyMap<string, string> {
    const input = inputOf(paths, identities);
    const model = input.models.find((candidate) => candidate.path === path);
    return model === undefined ? new Map() : emitSpecs(input, model);
}

/**
 * Renders one test file of an endpoint.
 *
 * @param paths - The paths of the API.
 * @param path - The endpoint.
 * @param file - The file, without its ending.
 * @returns Its content, or nothing when there is no such file.
 */
export function specOf(paths: TPaths, path: string, file = 'crud'): string {
    return filesOf(paths, path).get(`${file}.spec.ts`) ?? '';
}

/**
 * Renders every test file of every endpoint, one after another.
 *
 * @param paths - The paths of the API.
 * @returns The content.
 */
export function everySpecOf(paths: TPaths): string {
    const input = inputOf(paths);
    return input.models.map((model) => [...emitSpecs(input, model).values()].join('')).join('');
}

/**
 * Renders the `data.ts` of every endpoint, one after another.
 *
 * @param paths - The paths of the API.
 * @returns The content.
 */
export function dataOf(paths: TPaths): string {
    const input = inputOf(paths);
    return input.models.map((model) => new TestDataEmitter(input, model).render() ?? '').join('');
}

/**
 * Lists the titles of the tests in a file.
 *
 * @param source - The file.
 * @returns The titles.
 */
export function titlesOf(source: string): readonly string[] {
    return [...source.matchAll(/^ *test\((['`])(.+?)\1,/gmu)].map((match) => match[2] ?? '');
}
