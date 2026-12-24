// Decides where a response holds an item and its identifier, for clean-up and for generated tests.

import { lastParameter } from './path-pattern.ts';

/** The properties that commonly wrap one item in a response. */
const ITEM_WRAPPERS = ['data', 'result', 'item'] as const;

/** What an API may put beside a wrapped item, written as {@link plainName} does. */
const ENVELOPE_NAMES: ReadonlySet<string> = new Set([
    'apiversion',
    'code',
    'error',
    'errors',
    'included',
    'jsonapi',
    'links',
    'message',
    'messages',
    'meta',
    'metadata',
    'ok',
    'requestid',
    'status',
    'statuscode',
    'success',
    'timestamp',
    'traceid',
    'version',
    'warnings',
]);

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
 * Finds the properties that may hold the identifier of an item, the best one first: one with the name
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
    return [...new Set(wanted.endsWith('id') ? [wanted, 'id'] : [wanted])].flatMap((name) =>
        names.filter((candidate) => plainName(candidate) === name),
    );
}

/**
 * Finds the property that wraps the item in a response.
 *
 * @remarks
 * A body with anything of its own beside the property is the item itself. An order line can have an
 * `item`, and a webhook `data`, whose `id` is that of something else.
 *
 * @param names - The names of the body's properties.
 * @param canWrap - Whether a property holds something that can be an item.
 * @returns The name, or `undefined` when the body is not a wrapper.
 *
 * @internal
 */
export function wrapperIn(
    names: readonly string[],
    canWrap: (name: string) => boolean,
): string | undefined {
    const wrapper = ITEM_WRAPPERS.find((name) => names.includes(name) && canWrap(name));
    return names.every((name) => name === wrapper || ENVELOPE_NAMES.has(plainName(name)))
        ? wrapper
        : undefined;
}

/**
 * Writes the plural forms that a word can have in a path.
 *
 * @param word - The word, in lower case.
 * @returns The word itself and its plurals.
 */
function formsOf(word: string): readonly string[] {
    return [
        word,
        `${word}s`,
        `${word}es`,
        word.replace(/y$/u, 'ies'),
        word.replace(/fe?$/u, 'ves'),
        word.replace(/is$/u, 'es'),
        word.replace(/(?:ex|ix)$/u, 'ices'),
        word.replace(/person$/u, 'people'),
        word.replace(/child$/u, 'children'),
    ];
}

/**
 * Whether the last parameter of an item's path is the identifier of what the path is about, as in
 * `/users/{userId}`. In `/groups/{groupId}/members/{userId}` it is that of something else, so the
 * `id` of a member may not be used for it.
 *
 * @param itemPath - The path of an item.
 * @returns `true` also for a parameter that is only called `id`.
 */
function namesItsOwnItem(itemPath: string): boolean {
    const kind = kindOf(itemPath);
    const literal = itemPath.split('/').findLast((part) => part !== '' && !part.includes('{'));
    const about = plainName(literal ?? '');
    return (
        kind === '' ||
        (about !== '' && formsOf(kind).some((form) => form.endsWith(about) || about.endsWith(form)))
    );
}

/**
 * Reads what the last parameter of a path identifies.
 *
 * @param itemPath - The path of an item, such as `/users/{userId}`.
 * @returns The word, such as `user`, or an empty string for a parameter such as `id`.
 */
function kindOf(itemPath: string): string {
    return plainName(lastParameter(itemPath)).replace(/(?:uu|gu)?id$/u, '');
}

/**
 * Finds the properties that certainly hold the identifier of an item, the best one first. Unlike
 * {@link identifierKeys}, it leaves out an `id` that can be that of something else: a wrong
 * identifier changes or deletes a record that no test created.
 *
 * @param names - The names of the item's properties.
 * @param itemPath - The path of an item, such as `/users/{userId}`.
 * @param isObject - Whether a property holds an object. When a body has the user in `user`, its own
 *   `id` is not that of the user.
 * @returns The names that qualify.
 *
 * @internal
 */
export function ownIdentifierKeys(
    names: readonly string[],
    itemPath: string,
    isObject: (name: string) => boolean,
): readonly string[] {
    const parameter = lastParameter(itemPath);
    const kind = kindOf(itemPath);
    const isOwn =
        namesItsOwnItem(itemPath) &&
        !names.some((name) => plainName(name) === kind && isObject(name));
    return identifierKeys(names, parameter).filter(
        (name) => isOwn || plainName(name) === plainName(parameter),
    );
}
