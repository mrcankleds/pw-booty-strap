// The fields of an object that a request sends, and how an object with them is written.

import { annotationOf, mergedSchema, type IMergedSchema } from '../schemas.ts';
import type { TJsonObject } from '../../spec/json.ts';
import { keyOf } from '../../../../generate/index.ts';

/**
 * The fields of an object.
 *
 * @internal
 */
export interface ISampleFields {
    /** The source of each field's value, by name. */
    readonly fields: ReadonlyMap<string, string>;
    /** The required fields that no value could be made for. */
    readonly missing: readonly string[];
}

/**
 * A field of an object that a request can send.
 *
 * @internal
 */
export interface ISchemaValue {
    /** The path to it, for descriptions, such as `address.street` or `tags[0]`. */
    readonly path: string;
    /** Its schema, as the document writes it. */
    readonly property: unknown;
    /** The same schema, merged. */
    readonly merged: IMergedSchema | undefined;
}

/**
 * A field of an object that a request can send.
 *
 * @internal
 */
export interface ISendableField extends ISchemaValue {
    /** Its name. */
    readonly field: string;
    /** Whether the object must have it. */
    readonly isRequired: boolean;
}

/**
 * How deep the fields of nested objects are looked at.
 *
 * @internal
 */
export const DEEPEST = 3;

/**
 * Lists the fields of an object that can be sent: all but those that only the server sets.
 *
 * @param document - The whole document.
 * @param node - The schema of the object.
 * @param prefix - The path to the object, such as `address.`.
 * @param depth - How many objects are around it.
 * @returns The fields, or none for an object that is nested too deeply.
 *
 * @internal
 */
export function sendableFields(
    document: TJsonObject,
    node: unknown,
    prefix: string,
    depth: number,
): readonly ISendableField[] {
    const object = depth < DEEPEST ? mergedSchema(document, node) : undefined;
    return [...(object?.properties ?? [])]
        .filter(([, property]) => annotationOf(document, property, 'readOnly') !== true)
        .map(([field, property]) => ({
            field,
            path: `${prefix}${field}`,
            property,
            merged: mergedSchema(document, property),
            isRequired: object?.required.has(field) === true,
        }));
}

/**
 * Writes an object with the given fields.
 *
 * @param fields - The source of each value, by name.
 * @returns The object as source text, on one line.
 *
 * @internal
 */
export function objectCode(fields: ReadonlyMap<string, string>): string {
    const members = [...fields].map(([name, code]) => `${keyOf(name)}: ${code}`);
    return members.length === 0 ? '{}' : `{ ${members.join(', ')} }`;
}

/**
 * Turns changes to the fields of a nested object into values for the field that holds it.
 *
 * @typeParam TChange - What describes a change.
 * @param sample - A valid object to start from.
 * @param changes - The changes, each to one of its fields.
 * @returns The changed objects, or none when no valid object can be made to start from.
 *
 * @internal
 */
export function changedObjects<TChange extends { readonly field: string; readonly code: string }>(
    sample: ISampleFields,
    changes: readonly TChange[],
): readonly (Omit<TChange, 'field' | 'code'> & { readonly code: string })[] {
    return sample.missing.length > 0
        ? []
        : changes.map(({ field, code, ...rest }) => ({
              ...rest,
              code: objectCode(new Map([...sample.fields, [field, code]])),
          }));
}
