// Writes the generated tests of one API into the project.

import { join, posix, relative, resolve, sep } from 'node:path';
import { TEST_DATA_FILE, refusalStatuses } from '../../../lib/settings/index.ts';
import { assertWritablePath } from '../../../lib/files/index.ts';
import { importPath, type FileWriter } from '../../../generate/index.ts';
import type { IApiTestKinds } from '../../../define-config.ts';
import type { IResolvedApiConfig } from '../../config.ts';
import type { IEndpointInfo } from '../analyse/endpoints.ts';
import { operationShapes } from '../analyse/operations/index.ts';
import { SchemaReader } from '../analyse/SchemaReader.ts';
import { operationTypeNames } from '../output/emit-text.ts';
import type { TSpecVersion } from '../spec/detect-version.ts';
import type { TJsonObject } from '../spec/json.ts';
import {
    renderApiData,
    renderDataIndex,
    renderTestData,
    TestDataEmitter,
    type ITestInput,
} from './emit-data.ts';
import { endpointModels } from './endpoint-models.ts';
import { emitSpecs } from './specs/index.ts';

/**
 * What writing tests needs to know about a generation run.
 *
 * @internal
 */
export interface ITestRun {
    /** The absolute project root. */
    readonly cwd: string;
    /** The validated config. */
    readonly resolved: IResolvedApiConfig;
    /** The absolute path of the identities file, when the project has one. */
    readonly identities: string | undefined;
    /** Records and writes the output files. */
    readonly writer: FileWriter;
    /** The absolute folder of the generated tests. */
    readonly testsFolder: string;
}

/**
 * What the generated tests of one API are made from.
 *
 * @internal
 */
interface ITestSource {
    /** The API's config. */
    readonly settings: IResolvedApiConfig['api'][string];
    /** The normalised spec. */
    readonly document: TJsonObject;
    /** The version of the spec. */
    readonly version: TSpecVersion;
    /** The endpoints of the spec. */
    readonly endpoints: readonly IEndpointInfo[];
    /** The names that the generated types export. */
    readonly generatedExports: ReadonlySet<string>;
}

/**
 * Whether tests are written for an API.
 *
 * @param config - The resolved config.
 * @param api - The API's config.
 * @returns `true` when the setting is on and the API does not opt out.
 *
 * @internal
 */
export function writesTests(
    config: IResolvedApiConfig,
    api: IResolvedApiConfig['api'][string],
): boolean {
    return config.generateTests !== false && api.generateTests !== false;
}

/**
 * Says whether the settings keep a kind of test.
 *
 * @param config - The resolved config.
 * @param api - The API's config.
 * @returns A function that is `false` for a kind that the API leaves out, or else every API.
 *
 * @internal
 */
export function kindFilter(
    config: IResolvedApiConfig,
    api: IResolvedApiConfig['api'][string],
): ITestInput['writes'] {
    const kindsOf = (setting: boolean | IApiTestKinds | undefined): IApiTestKinds =>
        typeof setting === 'object' ? setting : {};
    const shared = kindsOf(config.generateTests);
    const own = kindsOf(api.generateTests);
    return (kind) => own[kind] ?? shared[kind] ?? true;
}

/**
 * Renders the generated tests of one API.
 *
 * @param input - The API.
 * @param folder - The absolute folder of its tests.
 * @returns The content of each file, by its absolute path.
 */
function testFiles(input: ITestInput, folder: string): ReadonlyMap<string, string> {
    const files = new Map<string, string>();
    const withValues: string[] = [];
    for (const model of input.models) {
        const own = join(folder, model.names.folder);
        const values = new TestDataEmitter(input, model).render();
        if (values !== undefined) {
            files.set(join(own, 'data.ts'), values);
            withValues.push(model.names.folder);
        }
        for (const [name, content] of emitSpecs(input, model)) {
            files.set(join(own, name), content);
        }
    }
    return new Map([
        [join(folder, 'data.ts'), renderApiData(input)],
        [join(folder, 'index.ts'), renderDataIndex(input, withValues)],
        ...files,
    ]);
}

/**
 * Writes the generated tests of one API, and the file for the user's values when there is none yet.
 * Does nothing when the settings leave the API out.
 *
 * @param context - The shared state of the run.
 * @param slug - The API's slug.
 * @param source - The API's settings, spec and endpoints.
 *
 * @internal
 */
export async function writeTests(
    context: ITestRun,
    slug: string,
    source: ITestSource,
): Promise<void> {
    const { cwd, resolved, identities, writer, testsFolder } = context;
    const { document, version, endpoints, generatedExports } = source;
    if (!writesTests(resolved, source.settings)) {
        return;
    }
    const folder = join(testsFolder, slug);
    const output = resolve(cwd, resolved.output);
    const testData = join(output, slug, TEST_DATA_FILE);
    // Every endpoint has a folder of its own, as deep as this one.
    const endpointFolder = join(folder, 'endpoint');
    const input: ITestInput = {
        slug,
        schemas: new SchemaReader(document),
        models: endpointModels({
            endpoints,
            shapes: operationShapes(document, version),
            requestTypeOf: (id) => operationTypeNames(id, generatedExports).request,
        }),
        writes: kindFilter(resolved, source.settings),
        refusals: refusalStatuses(slug, { api: resolved.api, apiOptions: resolved }),
        testDataPath: relative(cwd, testData).split(sep).join(posix.sep),
        imports: {
            registry: importPath(endpointFolder, join(output, 'index.ts')),
            client: importPath(folder, join(output, slug, 'index.ts')),
            types: importPath(endpointFolder, join(output, slug, 'generated/types.gen.ts')),
            testData: importPath(folder, testData),
            identities: identities === undefined ? undefined : importPath(folder, identities),
        },
    };
    const files = testFiles(input, folder);
    await writer.writeOnce(testData, renderTestData(slug, input.models));
    for (const [file, content] of files) {
        await assertWritablePath(cwd, file);
        await writer.writeGenerated(file, content);
    }
    await writer.removeStale(folder, (path) => files.has(path));
}
