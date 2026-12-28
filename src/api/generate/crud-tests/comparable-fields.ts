// Decides which fields of a request body a test can expect to find again in a response.

import { ownIdentifierKeys, wrapperIn } from '../../identifier-key.ts';
import { annotationOf, arrayItems, mergedSchema } from '../analyse/schemas.ts';
import type { TJsonObject } from '../spec/json.ts';

/**
 * What a test compares after sending a body.
 *
 * @internal
 */
export interface IComparison {
    /** The fields that come back as they were sent. */
    readonly fields: readonly string[];
    /** Whether those are all the fields that can be sent. */
    readonly isWhole: boolean;
    /** The property of the response that holds the item, such as `data`. */
    readonly wrapper: string | undefined;
    /** The property of the request body that holds the item, when the fields are those inside it. */
    readonly sentIn: string | undefined;
}

/** Formats that servers write in more than one way, or never send back. */
const UNSTEADY_FORMATS: ReadonlySet<unknown> = new Set([
    'binary',
    'byte',
    'date-time',
    'duration',
    'password',
    'time',
]);

/**
 * Finds the object that describes an item in a response.
 *
 * @param document - The whole document.
 * @param response - The schema of the response.
 * @returns The schema of the item, and the property that wraps it.
 *
 * @internal
 */
export function itemIn(
    document: TJsonObject,
    response: unknown,
): { readonly item: unknown; readonly wrapper: string | undefined } {
    const properties = mergedSchema(document, response)?.properties ?? new Map<string, unknown>();
    const wrapper = wrapperIn(
        [...properties.keys()],
        (name) => mergedSchema(document, properties.get(name))?.types[0] === 'object',
    );
    return wrapper === undefined
        ? { item: response, wrapper }
        : { item: properties.get(wrapper), wrapper };
}

/**
 * Finds the property of an item in a response that certainly holds its identifier.
 *
 * @param document - The whole document.
 * @param item - The schema of the item.
 * @param itemPath - The path of an item.
 * @returns The name, or `undefined` when there is none.
 *
 * @internal
 */
export function ownKeyIn(
    document: TJsonObject,
    item: unknown,
    itemPath: string,
): string | undefined {
    const properties = mergedSchema(document, item)?.properties ?? new Map<string, unknown>();
    const [key] = ownIdentifierKeys(
        [...properties.keys()],
        itemPath,
        (name) => mergedSchema(document, properties.get(name))?.types[0] === 'object',
    );
    return key;
}

/** The ways to write an identifier, by the JSON type of its schema. */
const IDENTIFIER_KINDS: ReadonlyMap<unknown, 'number' | 'text'> = new Map([
    ['integer', 'number'],
    ['number', 'number'],
    ['string', 'text'],
]);

/**
 * Reads whether an identifier is a number or text. An API can use both: JSON:API has text in every
 * body, also where the path takes a number.
 *
 * @param document - The whole document.
 * @param schema - The schema of the identifier.
 * @returns The kind, or `undefined` when the schema does not say, or allows both.
 *
 * @internal
 */
export function identifierKind(
    document: TJsonObject,
    schema: unknown,
): 'number' | 'text' | undefined {
    const types = mergedSchema(document, schema)?.types ?? [];
    const [kind, ...others] = new Set(types.map((type) => IDENTIFIER_KINDS.get(type)));
    return others.length === 0 ? kind : undefined;
}

/**
 * Finds the item in a request body, when a test sends the property that wraps it.
 *
 * @param document - The whole document.
 * @param sent - The schema of the request body.
 * @param received - The properties of the item in the response. It can have one with the name of a
 *   wrapper itself, such as an order line's `item`.
 * @returns The schema of the item, the property that wraps it, and whether the body always has it. The
 *   type of one that may be left out allows `undefined`, so a test cannot compare it as it is.
 */
function sentItem(
    document: TJsonObject,
    sent: unknown,
    received: ReadonlyMap<string, unknown>,
): { readonly item: unknown; readonly sentIn: string | undefined; readonly isCertain: boolean } {
    const { item, wrapper } = itemIn(document, sent);
    const required = mergedSchema(document, sent)?.required ?? new Set<string>();
    const isCertain = wrapper !== undefined && required.has(wrapper);
    // A body is sent with what it requires, or with everything when it requires nothing.
    const isSent = isCertain || required.size === 0;
    return wrapper === undefined || received.has(wrapper) || !isSent
        ? { item: sent, sentIn: undefined, isCertain: true }
        : { item, sentIn: wrapper, isCertain };
}

/**
 * Compares the schemas of a request body and a response.
 *
 * @param document - The whole document.
 * @param sent - The schema of the request body.
 * @param received - The schema of the response.
 * @returns The fields that a test can compare. A field that the schema writes differently in the two,
 *   or that servers may write in another way, such as a time, is left out.
 *
 * @internal
 */
export function comparableFields(
    document: TJsonObject,
    sent: unknown,
    received: unknown,
): IComparison {
    const { item, wrapper } = itemIn(document, received);
    const to = mergedSchema(document, item)?.properties ?? new Map<string, unknown>();
    const { item: body, sentIn, isCertain } = sentItem(document, sent, to);
    const from = mergedSchema(document, body)?.properties ?? new Map<string, unknown>();
    const writable = [...from].filter(
        ([, property]) => annotationOf(document, property, 'readOnly') !== true,
    );
    const fields = writable
        .filter(([name, property]) => to.has(name) && comesBack(document, property, to.get(name)))
        .map(([name]) => name);
    return { fields, isWhole: isCertain && fields.length === writable.length, wrapper, sentIn };
}

/**
 * Whether servers keep a value to themselves, or may write it in another way.
 *
 * @param keywords - The keywords of its schema.
 * @returns `true` when a test cannot compare it.
 *
 * @internal
 */
export function isUnsteady(keywords: TJsonObject): boolean {
    return keywords['writeOnly'] === true || UNSTEADY_FORMATS.has(keywords['format']);
}

/**
 * Whether a value comes back as it was sent.
 *
 * @param document - The whole document.
 * @param sent - The schema of the value in the request.
 * @param received - Its schema in the response.
 * @param depth - How many objects are around it.
 * @returns `true` when both describe the same kind of value, all the way down.
 */
function comesBack(document: TJsonObject, sent: unknown, received: unknown, depth = 0): boolean {
    const from = mergedSchema(document, sent);
    const to = mergedSchema(document, received);
    if (from === undefined || to === undefined || depth > 5 || isUnsteady(from.keywords)) {
        return false;
    }
    const [type] = from.types;
    if (type !== to.types[0]) {
        return false;
    }
    if (type === 'array') {
        const items = arrayItems(document, sent) ?? {};
        return comesBack(document, items, arrayItems(document, received) ?? {}, depth + 1);
    }
    return [...from.properties].every(
        ([name, property]) =>
            to.properties.has(name) &&
            comesBack(document, property, to.properties.get(name), depth + 1),
    );
}
