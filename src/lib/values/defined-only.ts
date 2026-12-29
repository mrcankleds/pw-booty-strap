// Leaves `undefined` properties out of an options object.

/**
 * Copies an object without its `undefined` properties, for options that must be left out rather
 * than set to `undefined`. A `null`, such as `viewport: null`, is a value and is kept.
 *
 * @typeParam T - The object type.
 * @param value - The object.
 * @returns The object with only its defined properties.
 *
 * @internal
 */
export function definedOnly<T extends object>(
    value: T,
): { [TKey in keyof T]?: Exclude<T[TKey], undefined> } {
    const result: { [TKey in keyof T]?: Exclude<T[TKey], undefined> } = {};
    for (const key of Object.keys(value)) {
        const item: unknown = Reflect.get(value, key);
        if (item !== undefined) {
            Reflect.set(result, key, item);
        }
    }
    return result;
}
