// Tells the forms of the `schema` setting apart: a URL, a URL with an identity, a file or a list.

import type { ISchemaSource, TSchemaSetting } from '../../../define-config.ts';
import { safeUrl } from '../../../log/format.ts';

/**
 * Reports whether a schema location is a URL.
 *
 * @param location - A `schema` entry from the config.
 * @returns `true` for `http://` and `https://` locations.
 *
 * @internal
 */
export function isUrl(location: string): boolean {
    return /^https?:\/\//iu.test(location);
}

/**
 * Reports whether a schema is downloaded as an identity.
 *
 * @param schema - The `schema` entry of the config.
 * @returns `true` for the form with a `url` and an `identity`.
 *
 * @internal
 */
export function isSchemaSource(schema: TSchemaSetting | undefined): schema is ISchemaSource {
    return typeof schema === 'object' && 'url' in schema;
}

/**
 * Finds the URL that a schema is downloaded from.
 *
 * @param schema - The `schema` entry of the config.
 * @returns The URL, or `undefined` when the schema is read from files.
 *
 * @internal
 */
export function schemaUrlOf(schema: TSchemaSetting | undefined): string | undefined {
    if (isSchemaSource(schema)) {
        return schema.url;
    }
    return typeof schema === 'string' && isUrl(schema) ? schema : undefined;
}

/**
 * Describes a schema setting for the debug log.
 *
 * @param schema - The `schema` entry of the config.
 * @returns A short description, without secrets.
 *
 * @internal
 */
export function describeSchema(schema: TSchemaSetting | undefined): string {
    if (schema === undefined) {
        return 'default file in docs/api-schema';
    }
    if (isSchemaSource(schema)) {
        return `${safeUrl(schema.url)} as ${schema.identity}`;
    }
    return [schema].flat().map(safeUrl).join(', ');
}
