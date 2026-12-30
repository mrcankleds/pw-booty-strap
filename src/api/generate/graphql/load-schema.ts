// Reads the schema of a GraphQL API: from files, from an address of a file, or by asking the API.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
    buildClientSchema,
    buildSchema,
    getIntrospectionQuery,
    introspectionFromSchema,
    type GraphQLSchema,
    type IntrospectionQuery,
} from 'graphql';
import { safeUrl } from '../../../log/format.ts';
import type { TSchemaSetting } from '../../../define-config.ts';
import { downloadText, SchemaAccessError } from '../spec/bundle/index.ts';
import type { TJsonObject } from '../spec/json.ts';
import { loadDownloaded, schemaFiles, type ILoadedSpec, type ILoadOptions } from '../spec/load.ts';
import { introspectionIn, isGraphqlFile } from '../spec/schema-kind.ts';
import { schemaUrlOf } from '../spec/schema-source.ts';

/** A GraphQL schema that was read, and what became of its snapshot. */
export interface ILoadedGraphql extends Omit<ILoadedSpec, 'document'> {
    /** The schema. */
    readonly schema: GraphQLSchema;
}

/**
 * Reads a schema in GraphQL's own language.
 *
 * @param text - The text.
 * @param label - Where it is from, for the message.
 * @returns The schema. Directives that it does not declare are allowed, as in a federated graph.
 * @throws An `Error` that says what is wrong with the text.
 */
function readText(text: string, label: string): GraphQLSchema {
    try {
        return buildSchema(text, { assumeValidSDL: true });
    } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`${label} is not a valid GraphQL schema: ${reason}`, { cause: error });
    }
}

/**
 * Reads what an API says about its schema.
 *
 * @param document - The document with `__schema`.
 * @param label - Where it is from, for the message.
 * @returns The schema.
 * @throws An `Error` when the document has no schema, or not all of it.
 */
function readIntrospection(document: unknown, label: string): GraphQLSchema {
    const found = introspectionIn(document);
    if (found === undefined) {
        throw new Error(`${label} is not a GraphQL schema: it has no "__schema".`);
    }
    try {
        // `buildClientSchema` checks the shape itself, and throws when it is another.
        return buildClientSchema(found as unknown as IntrospectionQuery);
    } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`${label} is not a complete GraphQL schema: ${reason}`, { cause: error });
    }
}

/**
 * Parses JSON.
 *
 * @param text - The text.
 * @returns The value, or `undefined` when it is something else.
 */
function parsed(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/**
 * Asks an API for its schema.
 *
 * @param url - The address of the API.
 * @param options - Cancellation and who asks.
 * @returns The part of the answer with `__schema`.
 * @throws An `Error` that says what to do when the API does not tell.
 */
async function askForSchema(url: string, options: ILoadOptions): Promise<TJsonObject> {
    const advice =
        'Many APIs do not show their schema to everybody. Then save it as a file, such as docs/api-schema/shop.graphql, and set `schema` to that and `baseUrl` to this address.';
    let text: string;
    try {
        text = await downloadText(
            url,
            { signal: options.signal, credential: options.credential },
            JSON.stringify({ query: getIntrospectionQuery() }),
        );
    } catch (error: unknown) {
        if (error instanceof SchemaAccessError || options.signal?.aborted === true) {
            throw error;
        }
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`${reason} ${advice}`, { cause: error });
    }
    const found = introspectionIn(parsed(text));
    if (found === undefined) {
        throw new Error(`${safeUrl(url)} did not answer with a GraphQL schema. ${advice}`);
    }
    return { __schema: found['__schema'] };
}

/**
 * Loads the schema of one GraphQL API.
 *
 * @remarks
 * The address of an API is asked for its schema, and one that ends in `.graphql` is downloaded. Either
 * way the snapshot holds what an API would have said. A list of files is one schema in parts.
 *
 * @param slug - The API's slug.
 * @param setting - The `schema` entry of the config, if any.
 * @param options - Where the project is, and whether to stay offline.
 * @returns The schema, the snapshot path (URL mode only) and any warnings.
 * @throws An `Error` when no usable schema can be found.
 *
 * @internal
 */
export async function loadGraphql(
    slug: string,
    setting: TSchemaSetting | undefined,
    options: ILoadOptions,
): Promise<ILoadedGraphql> {
    const url = schemaUrlOf(setting);
    if (url !== undefined) {
        const { document, ...loaded } = await loadDownloaded(slug, options, async () => {
            if (!isGraphqlFile(new URL(url).pathname)) {
                return askForSchema(url, options);
            }
            const text = await downloadText(url, options);
            return { ...introspectionFromSchema(readText(text, safeUrl(url))) };
        });
        return { ...loaded, schema: readIntrospection(document, `The schema of "${slug}"`) };
    }
    const files = schemaFiles(slug, setting, options.cwd);
    const texts = await Promise.all(
        files.map(async (file) => readFile(resolve(options.cwd, file), 'utf8')),
    );
    const label = files.join(', ');
    const [only = ''] = texts;
    const schema =
        texts.length === 1 && /\.json$/iu.test(label)
            ? readIntrospection(parsed(only), label)
            : readText(texts.join('\n'), label);
    return { schema, snapshotPath: undefined, snapshotChanged: false, warnings: [] };
}
