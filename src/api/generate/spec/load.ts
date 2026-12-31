// Finds and reads an API's schema: a URL (with a local snapshot), a file, or a list of files.

import { messageOf } from '../../../lib/values/index.ts';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, posix, relative, resolve } from 'node:path';
import { writeFileAtomicIfChanged } from '../../../lib/files/index.ts';
import { LOGGER } from '../../../log/index.ts';
import { safeUrl } from '../../../log/format.ts';
import type { TSchemaSetting } from '../../../define-config.ts';
import {
    bundleFile,
    bundleUrl,
    collectExternalRefs,
    RefPolicyError,
    SchemaAccessError,
    type ISchemaCredential,
} from './bundle/index.ts';
import { isRecord, type TJsonObject } from './json.ts';
import { mergeSpecs } from './merge-specs.ts';
import { isSchemaSource, isUrl, schemaUrlOf } from './schema-source.ts';

/**
 * The logger for schema loading.
 *
 * @internal
 */
const LOG = LOGGER.child('load');

/**
 * Where the schemas that a user keeps are looked for, relative to the project root.
 *
 * @internal
 */
const SCHEMA_DIRECTORY = 'docs/api-schema';

/**
 * Where URL snapshots are saved, relative to the project root. Nobody keeps their own files here,
 * so switching an API from a file to a URL cannot replace the file.
 *
 * @internal
 */
const SNAPSHOT_DIRECTORY = posix.join(SCHEMA_DIRECTORY, 'snapshots');

/**
 * The property that marks a file as a snapshot, because JSON has no comments. OpenAPI and Swagger
 * allow any property that starts with `x-`.
 *
 * @internal
 */
const SNAPSHOT_MARKER = 'x-pw-booty-strap-snapshot';

/**
 * What the marker says to somebody who opens the file.
 *
 * @internal
 */
const SNAPSHOT_NOTE = 'Downloaded by generate-api, which replaces this file. Do not edit it.';

/**
 * The extensions tried, in order, when an API has no `schema` in the config.
 *
 * @internal
 */
const DEFAULT_EXTENSIONS = ['json', 'yaml', 'yml', 'graphql'] as const;

/**
 * How to load a schema.
 *
 * @public
 */
export interface ILoadOptions {
    /** The project root: relative schema paths and the snapshot directory are resolved here. */
    readonly cwd: string;
    /** Skip the network and use the snapshot. */
    readonly offline: boolean;
    /** Cancels loading. A cancelled download does not fall back to the snapshot. */
    readonly signal?: AbortSignal | undefined;
    /** Who downloads the schema. Without it, no credentials are sent. */
    readonly credential?: ISchemaCredential | undefined;
}

/**
 * A loaded schema.
 *
 * @public
 */
export interface ILoadedSpec {
    /** The parsed document with external `$ref`s bundled in. */
    readonly document: TJsonObject;
    /** The snapshot file (the bundled, self-contained schema), relative to the project root, when it came from a URL. */
    readonly snapshotPath: string | undefined;
    /** Whether this run wrote the snapshot because it was new or different. */
    readonly snapshotChanged: boolean;
    /** Non-fatal problems, such as having fallen back to the snapshot. */
    readonly warnings: readonly string[];
}

/**
 * Where the snapshot of an API's URL schema is kept.
 *
 * @param slug - The API's slug.
 * @returns The path, relative to the project root, with forward slashes on every system.
 *
 * @internal
 */
export function snapshotPathOf(slug: string): string {
    return posix.join(SNAPSHOT_DIRECTORY, `${slug}.json`);
}

/**
 * Checks that a download may be saved: there is no snapshot yet, or this package wrote the one there.
 *
 * @param absolute - The absolute snapshot path.
 * @param snapshotPath - The snapshot path shown in messages.
 * @throws An `Error` when the file there is somebody's own.
 */
async function assertOwnSnapshot(absolute: string, snapshotPath: string): Promise<void> {
    if (!existsSync(absolute)) {
        return;
    }
    let current: unknown;
    try {
        current = JSON.parse(await readFile(absolute, 'utf8'));
    } catch (error: unknown) {
        if (!(error instanceof SyntaxError)) {
            throw error;
        }
    }
    if (!isRecord(current) || !(SNAPSHOT_MARKER in current)) {
        throw new Error(
            `Refusing to replace ${snapshotPath}, because generate-api did not write it. Move it out of ${SNAPSHOT_DIRECTORY}, or delete it if you do not need it.`,
        );
    }
}

/**
 * Reads a snapshot without any network access.
 *
 * @param absolute - The absolute snapshot path.
 * @param snapshotPath - The snapshot path shown in messages.
 * @returns The snapshot document, without the marker.
 * @throws An `Error` when the snapshot still has external `$ref`s, which would need the network.
 */
async function readSnapshot(absolute: string, snapshotPath: string): Promise<TJsonObject> {
    const parsed: unknown = JSON.parse(await readFile(absolute, 'utf8'));
    if (!isRecord(parsed)) {
        throw new Error(`${snapshotPath} is not an OpenAPI or Swagger document.`);
    }
    const document = Object.fromEntries(
        Object.entries(parsed).filter(([name]) => name !== SNAPSHOT_MARKER),
    );
    const external = collectExternalRefs(document);
    if (external.length > 0) {
        throw new Error(
            `The snapshot ${snapshotPath} has external $refs (${external.slice(0, 3).join(', ')}), which need the network. Run once without --offline to refresh it.`,
        );
    }
    return document;
}

/**
 * Loads a schema that is downloaded, keeping its snapshot in `docs/api-schema/snapshots/` up to date, and
 * falling back to that snapshot when the download fails or `offline` is set.
 *
 * @remarks
 * The snapshot is the BUNDLED, self-contained form of the remote schema (all `$ref`s inlined), not
 * the raw download. It is written only after bundling succeeds, atomically, so a failed refresh
 * keeps the previous snapshot. Offline runs read it without any network request.
 *
 * @param slug - The API's slug, which names the snapshot.
 * @param options - Where the project is, and whether to stay offline.
 * @param download - Downloads the document, and is given a function that reports a warning.
 * @returns The bundled document, the snapshot path and any warnings.
 * @throws An `Error` when the download fails and there is no usable snapshot, when access is refused
 *   or the download cancelled, whether or not there is a snapshot, or when a file of the user is where the snapshot goes.
 */
export async function loadDownloaded(
    slug: string,
    options: ILoadOptions,
    download: (warn: (message: string) => void) => Promise<TJsonObject>,
): Promise<ILoadedSpec> {
    const snapshotPath = snapshotPathOf(slug);
    const absolute = resolve(options.cwd, snapshotPath);
    const warnings: string[] = [];
    let reason = '--offline was given';
    if (options.offline) {
        LOG.debug(`${slug}: offline, using snapshot ${snapshotPath}`);
    } else {
        await assertOwnSnapshot(absolute, snapshotPath);
        LOG.debug(`${slug}: downloading schema`);
        try {
            const document = await download((message) => warnings.push(message));
            const snapshotChanged = await writeFileAtomicIfChanged(
                absolute,
                `${JSON.stringify({ [SNAPSHOT_MARKER]: SNAPSHOT_NOTE, ...document }, null, 2)}\n`,
            );
            return { document, snapshotPath, snapshotChanged, warnings };
        } catch (error: unknown) {
            if (
                error instanceof RefPolicyError ||
                error instanceof SchemaAccessError ||
                options.signal?.aborted === true
            ) {
                throw error;
            }
            reason = messageOf(error);
            LOG.debug(`${slug}: download failed, falling back to snapshot`);
        }
    }
    if (!existsSync(absolute)) {
        throw new Error(
            `Could not load the "${slug}" schema (${reason}) and there is no snapshot at ${snapshotPath}.`,
        );
    }
    warnings.push(`Using the snapshot ${snapshotPath} for "${slug}" because ${reason}.`);
    return {
        document: await readSnapshot(absolute, snapshotPath),
        snapshotPath,
        snapshotChanged: false,
        warnings,
    };
}

/**
 * Finds the default schema file of an API: `docs/api-schema/<slug>.json`, `.yaml`, `.yml` or `.graphql`.
 *
 * @param slug - The API's slug.
 * @param cwd - The project root.
 * @returns The path relative to the project root.
 * @throws An `Error` listing the paths tried when none exists.
 */
function findDefaultFile(slug: string, cwd: string): string {
    const candidates = DEFAULT_EXTENSIONS.map((extension) =>
        posix.join(SCHEMA_DIRECTORY, `${slug}.${extension}`),
    );
    const found = candidates.find((candidate) => existsSync(resolve(cwd, candidate)));
    if (found === undefined) {
        throw new Error(
            `No schema for "${slug}". Set "schema" in the config, or add one of: ${candidates.join(', ')}.`,
        );
    }
    return found;
}

/**
 * Lists the files that a schema is read from.
 *
 * @param slug - The API's slug.
 * @param schema - The `schema` entry of the config, if any, which is not a URL.
 * @param cwd - The project root.
 * @returns The files as the config writes them, or the default one.
 * @throws An `Error` when one is a URL or does not exist.
 *
 * @internal
 */
export function schemaFiles(
    slug: string,
    schema: TSchemaSetting | undefined,
    cwd: string,
): readonly string[] {
    const locations =
        schema === undefined || isSchemaSource(schema)
            ? [findDefaultFile(slug, cwd)]
            : [schema].flat();
    const urls = locations.filter(isUrl);
    if (urls.length > 0) {
        throw new Error(
            `A list of schemas may only contain files, not URLs: ${urls.map(safeUrl).join(', ')}.`,
        );
    }
    const missing = locations.filter((location) => !existsSync(resolve(cwd, location)));
    if (missing.length > 0) {
        throw new Error(
            `The schema of "${slug}" does not exist: ${missing.join(', ')}. Correct "schema" in the config, or add the file.`,
        );
    }
    return locations;
}

/**
 * Loads the schema of one API.
 *
 * @remarks
 * - A URL is downloaded and snapshotted to `docs/api-schema/snapshots/<slug>.json`, which is written
 *   only when it changed. If the download fails, or `offline` is set, the snapshot is used instead,
 *   but not when the server refuses access
 * - A file, or a list of files, is read and left untouched. Files of a list are merged
 * - With no `schema`, `docs/api-schema/<slug>.{json,yaml,yml}` is used
 *
 * @param slug - The API's slug.
 * @param schema - The `schema` entry of the config, if any.
 * @param options - Where the project is, and whether to stay offline.
 * @returns The bundled document, the snapshot path (URL mode only) and any warnings.
 * @throws An `Error` when no usable schema can be found.
 *
 * @public
 */
export async function loadSpec(
    slug: string,
    schema: TSchemaSetting | undefined,
    options: ILoadOptions,
): Promise<ILoadedSpec> {
    const url = schemaUrlOf(schema);
    if (url !== undefined) {
        const { signal, credential } = options;
        return loadDownloaded(slug, options, async (warn) =>
            bundleUrl(url, { signal, credential, warn }),
        );
    }
    const locations = schemaFiles(slug, schema, options.cwd);
    const warnings: string[] = [];
    const documents = await Promise.all(
        locations.map(async (location) =>
            bundleFile(
                isAbsolute(location) ? location : resolve(options.cwd, location),
                options.cwd,
                { signal: options.signal, warn: (message) => warnings.push(message) },
            ),
        ),
    );
    const document = mergeSpecs(
        documents,
        locations.map((location) => relative(options.cwd, resolve(options.cwd, location))),
    );
    return { document, snapshotPath: undefined, snapshotChanged: false, warnings };
}
