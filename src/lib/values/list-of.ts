// Makes a list of which some items depend on a condition.

/**
 * Makes a list from entries that may be left out: `undefined`, `null` and `false` are dropped, and
 * an array adds each of its items. An empty text is kept, as it is an empty line in a generated file.
 *
 * Arrays are always taken apart, so do not use this for a list whose items are arrays themselves.
 *
 * @typeParam TItem - The type of an item.
 * @param entries - Items, arrays of items, and conditions such as `isNeeded && 'item'`.
 * @returns The items that are left, in the same order.
 *
 * @example
 * ```ts
 * listOf('a', isNeeded && 'b', ['c', 'd']); // ['a', 'c', 'd'] when `isNeeded` is false
 * ```
 *
 * @internal
 */
export function listOf<TItem>(
    ...entries: readonly (TItem | readonly TItem[] | false | null | undefined)[]
): TItem[] {
    return entries.flatMap((entry) =>
        entry === undefined || entry === null || entry === false ? [] : entry,
    );
}
