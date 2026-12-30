// Tells a GraphQL schema from an OpenAPI one, before either is loaded.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { IResolvedApiConfig } from '../../config.ts';
import { isRecord, type TJsonObject } from './json.ts';
import { schemaFiles } from './load.ts';
import { schemaUrlOf } from './schema-source.ts';

/** The endings of files in GraphQL's own language. */
const GRAPHQL_FILE = /\.(?:graphqls?|gql)$/iu;

/** The end of the path of an address that is taken for a GraphQL API, or for such a file. */
const GRAPHQL_URL = /(?:\/graphql\/?|\.graphqls?|\.gql)$/iu;

/**
 * Whether a file or address holds a schema in GraphQL's own language.
 *
 * @param location - The path or address.
 * @returns `true` for the usual endings.
 *
 * @internal
 */
export function isGraphqlFile(location: string): boolean {
    return GRAPHQL_FILE.test(location);
}

/**
 * Finds the answer of an API that was asked for its GraphQL schema.
 *
 * @param document - A JSON document.
 * @returns The part with `__schema`, also when it was saved as the whole answer, or `undefined`.
 *
 * @internal
 */
export function introspectionIn(document: unknown): TJsonObject | undefined {
    if (!isRecord(document)) {
        return undefined;
    }
    const { data } = document;
    return [document, data].find(
        (candidate): candidate is TJsonObject =>
            isRecord(candidate) && isRecord(candidate['__schema']),
    );
}

/**
 * Whether the schema of an API is a GraphQL one.
 *
 * @param slug - The API's slug.
 * @param api - The API's config.
 * @param cwd - The project root.
 * @returns What `type` says, or else what the address or the files look like.
 * @throws An `Error` when a file of the schema does not exist.
 *
 * @internal
 */
export async function isGraphqlApi(
    slug: string,
    api: Pick<IResolvedApiConfig['api'][string], 'schema' | 'type'>,
    cwd: string,
): Promise<boolean> {
    if (api.type !== undefined) {
        return api.type === 'graphql';
    }
    const url = schemaUrlOf(api.schema);
    if (url !== undefined) {
        return URL.canParse(url) && GRAPHQL_URL.test(new URL(url).pathname);
    }
    const files = schemaFiles(slug, api.schema, cwd);
    if (files.some(isGraphqlFile)) {
        return true;
    }
    const [file = ''] = files;
    if (!/\.json$/iu.test(file)) {
        return false;
    }
    try {
        return (
            introspectionIn(JSON.parse(await readFile(resolve(cwd, file), 'utf8'))) !== undefined
        );
    } catch {
        // The loader of OpenAPI files says what is wrong with it.
        return false;
    }
}
