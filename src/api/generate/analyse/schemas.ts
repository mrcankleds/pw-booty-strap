// Reads one schema of a document, for the modules that do not have a `SchemaReader` yet.

import type { TJsonObject } from '../spec/json.ts';
import { SchemaReader, type IMergedSchema } from './SchemaReader.ts';

export { allowedValues, type IMergedSchema } from './SchemaReader.ts';

/**
 * See {@link SchemaReader.accepts}.
 *
 * @param document - The whole document.
 * @param field - The schema of the field.
 * @param parameter - The schema of the parameter.
 * @returns What the method returns.
 */
export const accepts = (document: TJsonObject, field: unknown, parameter: unknown): boolean =>
    new SchemaReader(document).accepts(field, parameter);

/**
 * See {@link SchemaReader.annotation}.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @param key - The annotation.
 * @returns What the method returns.
 */
export const annotationOf = (document: TJsonObject, node: unknown, key: string): unknown =>
    new SchemaReader(document).annotation(node, key);

/**
 * See {@link SchemaReader.items}.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns What the method returns.
 */
export const arrayItems = (document: TJsonObject, node: unknown): unknown =>
    new SchemaReader(document).items(node);

/**
 * See {@link SchemaReader.merged}.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns What the method returns.
 */
export const mergedSchema = (document: TJsonObject, node: unknown): IMergedSchema | undefined =>
    new SchemaReader(document).merged(node);

/**
 * See {@link SchemaReader.nameOf}.
 *
 * @param document - The whole document.
 * @param schema - The schema.
 * @returns What the method returns.
 */
export const componentNameOf = (document: TJsonObject, schema: unknown): string | undefined =>
    new SchemaReader(document).nameOf(schema);

/**
 * See {@link SchemaReader.target}.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns What the method returns.
 */
export const targetOf = (document: TJsonObject, node: unknown): TJsonObject | undefined =>
    new SchemaReader(document).target(node);
