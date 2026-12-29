// Reads some of the fields of a value whose type is not known.

import { isRecord } from '../../lib/values/index.ts';

/**
 * Takes some of the fields of an object, to compare or send only those.
 *
 * @param source - The object.
 * @param fields - The names of the fields.
 * @returns A new object with those of the fields that the object has.
 *
 * @public
 */
export function pick(source: unknown, ...fields: readonly string[]): Record<string, unknown> {
    const entries = Object.entries(fieldsOf(source));
    return Object.fromEntries(entries.filter(([name]) => fields.includes(name)));
}

/**
 * Reads the properties of a value that may not be an object.
 *
 * @param value - The value.
 * @returns The object, or an empty one.
 *
 * @internal
 */
export function fieldsOf(value: unknown): Readonly<Record<string, unknown>> {
    return isRecord(value) ? value : {};
}
