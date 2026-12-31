// The object and array type guards shared by the API generator and the auth runtime.

/**
 * Narrows a value to a plain object: not `null`, not an array.
 *
 * @example
 * ```ts
 * const parsed: unknown = JSON.parse(text);
 * if (isRecord(parsed)) {
 *     console.log(parsed['name']);
 * }
 * ```
 *
 * @param value - The value to test.
 * @returns `true` for objects that are neither `null` nor arrays, so that properties can be read
 *   safely after narrowing.
 *
 * @internal
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Narrows a value to an array whose items must still be narrowed before use.
 *
 * @remarks
 * `Array.isArray` narrows to `any[]`, which lets unchecked item access through; this guard narrows
 * to `readonly unknown[]` instead, so callers need no cast.
 *
 * @example
 * ```ts
 * const cookies = state['cookies'];
 * if (isUnknownArray(cookies)) {
 *     for (const cookie of cookies) {
 *         // `cookie` is `unknown` here.
 *     }
 * }
 * ```
 *
 * @param value - The value to test.
 * @returns `true` for arrays.
 *
 * @internal
 */
export function isUnknownArray(value: unknown): value is readonly unknown[] {
    return Array.isArray(value);
}

/**
 * Reads a value that should be an array, for a setting or a part of a schema that may be missing.
 *
 * @param value - The value.
 * @returns The array, or an empty one for anything else.
 *
 * @internal
 */
export function arrayOf(value: unknown): readonly unknown[] {
    return isUnknownArray(value) ? value : [];
}
