// Decides where a response holds an item and its identifier, for clean-up and for generated tests.

/**
 * The properties that commonly wrap one item in a response.
 *
 * @internal
 */
export const ITEM_WRAPPERS = ['data', 'result', 'item'] as const;

/**
 * Writes a name without the differences between naming styles, so that `order_id` equals `orderId`.
 *
 * @param name - The name.
 * @returns Its letters and digits, in lower case.
 */
function plainName(name: string): string {
    return name.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
}

/**
 * Finds the properties that can hold the identifier of an item, the best one first: one with the name
 * of the path parameter, or `id` when the parameter is some kind of id.
 *
 * @param names - The names of the item's properties.
 * @param parameter - The name of the path parameter, such as `userId`.
 * @returns The names that qualify.
 *
 * @internal
 */
export function identifierKeys(names: readonly string[], parameter: string): readonly string[] {
    const wanted = plainName(parameter);
    return (wanted.endsWith('id') ? [wanted, 'id'] : [wanted]).flatMap((name) =>
        names.filter((candidate) => plainName(candidate) === name),
    );
}
