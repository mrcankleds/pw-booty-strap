// Writes the client and the tests of one GraphQL API.

import { join, posix, relative, resolve, sep } from 'node:path';
import type { GraphQLSchema } from 'graphql';
import { importPath } from '../../../generate/index.ts';
import { assertWritablePath } from '../../../lib/files/index.ts';
import { TEST_DATA_FILE } from '../../../lib/settings/index.ts';
import type { IResolvedApiConfig } from '../../config.ts';
import { kindFilter, writesTests, type ITestRun } from '../crud-tests/index.ts';
import { renderAuth } from '../output/emit.ts';
import { renderGraphqlWrapper, renderSchema } from './emit-schema.ts';
import { renderGraphqlTestData, renderGraphqlTests } from './tests/index.ts';

/** One GraphQL API of the config, with its schema read. */
export interface IGraphqlApi {
    /** The API's slug. */
    readonly slug: string;
    /** The API's config. */
    readonly api: IResolvedApiConfig['api'][string];
    /** The address that requests go to. */
    readonly baseUrl: string;
    /** The schema. */
    readonly schema: GraphQLSchema;
}

/**
 * Writes the generated tests of a GraphQL API, and the file for the user's values when there is none.
 *
 * @param run - The shared state of the run.
 * @param graphqlApi - The API.
 */
async function writeGraphqlTests(run: ITestRun, graphqlApi: IGraphqlApi): Promise<void> {
    const { slug, api, schema } = graphqlApi;
    const { cwd, resolved, identities, writer, testsFolder } = run;
    const folder = join(testsFolder, slug);
    const output = resolve(cwd, resolved.output);
    const testData = join(output, slug, TEST_DATA_FILE);
    const files = renderGraphqlTests({
        slug,
        schema,
        writes: kindFilter(resolved, api),
        imports: {
            registry: importPath(folder, join(output, 'index.ts')),
            client: importPath(folder, join(output, slug, 'index.ts')),
            testData: importPath(folder, testData),
            identities: identities === undefined ? undefined : importPath(folder, identities),
        },
        testDataPath: relative(cwd, testData).split(sep).join(posix.sep),
    });
    await writer.writeOnce(testData, renderGraphqlTestData(slug));
    for (const [name, content] of files) {
        await assertWritablePath(cwd, join(folder, name));
        await writer.writeGenerated(join(folder, name), content);
    }
    await writer.removeStale(folder, (path) => files.has(relative(folder, path)));
}

/**
 * Writes the client of one GraphQL API, and its tests when the settings ask for them.
 *
 * @param run - The shared state of the run.
 * @param graphqlApi - The API.
 *
 * @internal
 */
export async function generateGraphql(run: ITestRun, graphqlApi: IGraphqlApi): Promise<void> {
    const { cwd, resolved, writer } = run;
    const { slug, api, baseUrl, schema } = graphqlApi;
    const folder = resolve(cwd, resolved.output, slug);
    await writer.writeGenerated(join(folder, 'schema.ts'), renderSchema(slug, schema));
    await writer.writeGenerated(
        join(folder, 'index.ts'),
        renderGraphqlWrapper({
            slug,
            baseUrl,
            includeErrorBody: api.includeErrorBody ?? resolved.includeErrorBody,
        }),
    );
    await writer.writeOnce(
        join(folder, 'auth.ts'),
        renderAuth(slug, ['token'], { token: { type: 'http', scheme: 'bearer' } }),
    );
    if (writesTests(resolved, api)) {
        await writeGraphqlTests(run, graphqlApi);
    }
}
