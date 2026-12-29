// Finds what to send with the download of a schema that only some people may read: a token of one of
// the project's identities.

import { relative } from 'node:path';
import { warnIfInsecure } from '../../../auth/internal/shared.ts';
import { IdentityManager } from '../../../auth/runtime/IdentityManager.ts';
import type { IIdentities } from '../../../auth/types.ts';
import type { ISchemaSource } from '../../../define-config.ts';
import { importProjectFile } from '../../../generate/index.ts';
import { isRecord } from '../../../lib/values/index.ts';
import { LOGGER } from '../../../log/index.ts';
import { credentialNameFor } from '../../client/index.ts';
import { DEFAULT_IDENTITIES_PATH, type IResolvedApiConfig } from '../../config.ts';
import { SchemaAccessError, type ISchemaCredential } from './bundle/index.ts';
import type { ILoadOptions } from './load.ts';
import { isSchemaSource } from './schema-source.ts';

/**
 * The header that a token goes in, unless the config names another.
 *
 * @internal
 */
const DEFAULT_HEADER = 'Authorization';

/**
 * Reports whether a value is what `defineIdentities` returns.
 *
 * @param value - An export of the identities file.
 * @returns `true` when it has identities and their options.
 */
function isIdentities(value: unknown): value is IIdentities {
    return isRecord(value) && isRecord(value['identities']) && isRecord(value['options']);
}

/**
 * Loads the project's identities.
 *
 * @param file - The absolute path of the identities file, or `undefined` when there is none.
 * @param cwd - The project root, for messages.
 * @returns The manager that gets their tokens.
 * @throws An `Error` when there is no such file, or it does not export `IDENTITIES`.
 */
async function openIdentities(file: string | undefined, cwd: string): Promise<IdentityManager> {
    if (file === undefined) {
        throw new Error(
            `A \`schema\` has an \`identity\`, but there is no ${DEFAULT_IDENTITIES_PATH}. Create it, or name your file in apiOptions.identities.`,
        );
    }
    const exported = await importProjectFile(file);
    const identities = isRecord(exported) ? exported['IDENTITIES'] : undefined;
    if (!isIdentities(identities)) {
        throw new Error(
            `${relative(cwd, file)} must export IDENTITIES, made with \`defineIdentities\`.`,
        );
    }
    return new IdentityManager(identities);
}

/**
 * Prepares the credential for one schema. No token is asked for until it is needed.
 *
 * @param slug - The API's slug.
 * @param source - The `schema` entry of the config.
 * @param manager - The project's identities.
 * @returns The credential.
 * @throws An `Error` when the identity is not declared or has no token for this API.
 */
function credentialOf(
    slug: string,
    source: ISchemaSource,
    manager: IdentityManager,
): ISchemaCredential {
    const { identity: name, header } = source;
    warnIfInsecure(source.url, LOGGER, 'Schema download');
    const identity = manager.handle(name);
    const credential = credentialNameFor(identity, slug);
    if (credential === undefined) {
        throw new Error(
            `The identity "${name}" has no token to download the "${slug}" schema with. Give it a \`token\`: a browser login cannot be used here.`,
        );
    }
    return {
        identity: name,
        header: header ?? DEFAULT_HEADER,
        read: async (rejected) => {
            try {
                // A header of the API's own, such as `X-API-Key`, holds the token and nothing else.
                return await (header === undefined
                    ? identity.header(credential, { rejected })
                    : identity.token(credential, { rejected }));
            } catch (error: unknown) {
                const reason = error instanceof Error ? error.message : String(error);
                throw new SchemaAccessError(`Could not download the "${slug}" schema. ${reason}`, {
                    cause: error,
                });
            }
        },
    };
}

/**
 * Prepares the credentials for every schema that is downloaded as an identity. The identities file
 * is loaded only when there is one.
 *
 * @param apis - The settings of each API, by slug.
 * @param file - The absolute path of the identities file, or `undefined` when there is none.
 * @param options - The project root, for messages, and whether the run is offline. Then nothing is
 *   downloaded, so no credentials are needed.
 * @returns The credentials, by slug. An API without an entry is downloaded as nobody.
 * @throws An `Error` when an identity that a schema names cannot be used.
 *
 * @internal
 */
export async function schemaCredentials(
    apis: IResolvedApiConfig['api'],
    file: string | undefined,
    options: Pick<ILoadOptions, 'cwd' | 'offline'>,
): Promise<ReadonlyMap<string, ISchemaCredential>> {
    const sources = Object.entries(apis).flatMap(([slug, { schema }]) =>
        isSchemaSource(schema) ? [{ slug, source: schema }] : [],
    );
    if (options.offline || sources.length === 0) {
        return new Map();
    }
    const manager = await openIdentities(file, options.cwd);
    return new Map(sources.map(({ slug, source }) => [slug, credentialOf(slug, source, manager)]));
}
