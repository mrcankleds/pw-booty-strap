// Makes the smallest and largest values that a request body may hold, so that generated tests can
// check that the API accepts them.

import { allowedValues, type SchemaReader } from '../SchemaReader.ts';
import type { TJsonObject } from '../../spec/json.ts';
import { literal, quote } from '../../../../generate/index.ts';
import { changedObjects, DEEPEST, sendableFields, type ISchemaValue } from './object-fields.ts';
import {
    identifies,
    limitOf,
    listOf,
    LONGEST_TEXT,
    rangeOf,
    sampleFields,
    textMatching,
    type ISampleContext,
} from './samples/index.ts';

/**
 * A change to a valid body that takes one field to its limit.
 *
 * @internal
 */
export interface ILimitField {
    /** Which limit it is, to follow a route in a test's title, such as `with the longest name`. */
    readonly limit: string;
    /** The field of the body to change. */
    readonly field: string;
    /** The source of its new value. */
    readonly code: string;
}

/** A value at a limit of a schema. */
type TLimitValue = Omit<ILimitField, 'field'>;

/** The most items that are written into a list. */
const MOST_ITEMS = 100;

/** The ends of the types that databases store numbers in. Tools write them, and nobody means them. */
const TYPE_ENDS: ReadonlySet<number> = new Set([
    32_767,
    65_535,
    2_147_483_647,
    4_294_967_295,
    Number.MAX_SAFE_INTEGER,
]);

/**
 * Lists the changes that each take one field of an object to a limit of its schema: the shortest and
 * longest text, the smallest and largest number, and the fewest and most items.
 *
 * @remarks
 * Only limits that a correct API has to accept are among them. A field that identifies another
 * record is left out, for example, because there may be no record with the smallest number.
 *
 * @param context - The document and the values to start from.
 * @param node - The schema of the body.
 * @returns The changes, in the order of the fields.
 *
 * @internal
 */
export function limitFields(context: ISampleContext, node: unknown): readonly ILimitField[] {
    return fieldsOf(context, node, '', 0);
}

/**
 * Lists the changes to the fields of one object.
 *
 * @param context - The document and the values to start from.
 * @param node - The schema of the object.
 * @param prefix - The path to the object, such as `address.`.
 * @param depth - How many objects are around it.
 * @returns The changes.
 */
function fieldsOf(
    context: ISampleContext,
    node: unknown,
    prefix: string,
    depth: number,
): readonly ILimitField[] {
    return sendableFields(context.schemas, node, prefix, depth)
        .filter(({ field }) => !identifies(field))
        .flatMap((sent) =>
            valuesOf(context, sent, depth).map((value) => ({ ...value, field: sent.field })),
        );
}

/**
 * Lists the values at the limits of one field.
 *
 * @param context - The document and the values to start from.
 * @param value - The field.
 * @param depth - How many objects are around it.
 * @returns The values.
 */
function valuesOf(
    context: ISampleContext,
    value: ISchemaValue,
    depth: number,
): readonly TLimitValue[] {
    const { path, property, merged } = value;
    if (merged === undefined || allowedValues(merged.keywords) !== undefined) {
        return [];
    }
    const { keywords, types } = merged;
    switch (types.length === 1 ? types[0] : undefined) {
        case 'string':
            return textsOf(keywords, path);
        case 'integer':
            return numbersOf(keywords, path, true);
        case 'number':
            return numbersOf(keywords, path, false);
        case 'array':
            return listsOf(context, keywords, path);
        case 'object':
            return objectsOf(context, property, path, depth);
        default:
            return [];
    }
}

/**
 * Describes the two ends of a range, or the only value when they are the same.
 *
 * @param path - The path to the field.
 * @param low - The word for the low end and its source, if it can be tested.
 * @param high - The same for the high end.
 * @returns The values.
 */
function ends(
    path: string,
    low: readonly [word: string, code: string | undefined],
    high: readonly [word: string, code: string | undefined],
): readonly TLimitValue[] {
    return [low, high].flatMap(([word, code], index) =>
        code === undefined || (index === 0 && code === high[1])
            ? []
            : [{ limit: `with the ${word} ${path}`, code }],
    );
}

/**
 * Makes the shortest and the longest text. A text with a format is left out, because the right length
 * alone does not make it valid.
 *
 * @param keywords - The keywords of the schema.
 * @param path - The path to the field.
 * @returns The values.
 */
function textsOf(keywords: TJsonObject, path: string): readonly TLimitValue[] {
    const { format, pattern } = keywords;
    if (format !== undefined) {
        return [];
    }
    const textAt = (length: number | undefined): string | undefined => {
        if (length === undefined || length < 1 || length > LONGEST_TEXT) {
            return undefined;
        }
        if (typeof pattern !== 'string') {
            return `textOfLength(${String(length)})`;
        }
        const text = textMatching(pattern, { minLength: length, maxLength: length });
        return text === undefined ? undefined : quote(text);
    };
    return ends(
        path,
        ['shortest', textAt(limitOf(keywords, 'minLength'))],
        ['longest', textAt(limitOf(keywords, 'maxLength'))],
    );
}

/**
 * Makes the smallest and the largest number.
 *
 * @param keywords - The keywords of the schema.
 * @param path - The path to the field.
 * @param isWhole - Whether only whole numbers are allowed.
 * @returns The values. A decimal number that has to be more or less than its limit has no last one.
 */
function numbersOf(keywords: TJsonObject, path: string, isWhole: boolean): readonly TLimitValue[] {
    const { low, high, step } = rangeOf(keywords);
    const hasSteps = isWhole || limitOf(keywords, 'multipleOf') !== undefined;
    const isOpen = (keyword: string): boolean =>
        !hasSteps && keywords[keyword] !== undefined && keywords[keyword] !== false;
    const numberAt = (limit: number | undefined, round: 'ceil' | 'floor'): string | undefined => {
        if (limit === undefined || isTypeEnd(limit)) {
            return undefined;
        }
        const value = hasSteps
            ? Number((Math[round](Number((limit / step).toPrecision(15))) * step).toPrecision(15))
            : limit;
        return literal(value);
    };
    return ends(
        path,
        ['smallest', isOpen('exclusiveMinimum') ? undefined : numberAt(low, 'ceil')],
        ['largest', isOpen('exclusiveMaximum') ? undefined : numberAt(high, 'floor')],
    );
}

/**
 * Whether a limit is only the end of the type that a number is stored in.
 *
 * @param limit - The limit.
 * @returns `true` for limits such as 2147483647, and for numbers that JavaScript cannot count to.
 */
function isTypeEnd(limit: number): boolean {
    const size = Math.abs(limit);
    return size > Number.MAX_SAFE_INTEGER || TYPE_ENDS.has(size) || TYPE_ENDS.has(size - 1);
}

/**
 * Makes the lists with the fewest and the most items.
 *
 * @param context - The document and the values to start from.
 * @param keywords - The keywords of the schema.
 * @param path - The path to the field.
 * @returns The values. A list of something that identifies another record has none.
 */
function listsOf(
    context: ISampleContext,
    keywords: TJsonObject,
    path: string,
): readonly TLimitValue[] {
    if (pointsElsewhere(context.schemas, keywords['items'], 0)) {
        return [];
    }
    const listAt = (count: number | undefined): string | undefined => {
        if (count === undefined || count < 1 || count > MOST_ITEMS) {
            return undefined;
        }
        const items = listOf(context, { ...keywords, minItems: count }, path);
        const isRepeated = items !== undefined && new Set(items).size < items.length;
        return items === undefined || (keywords['uniqueItems'] === true && isRepeated)
            ? undefined
            : `[${items.join(', ')}]`;
    };
    return ends(
        path,
        ['fewest', listAt(limitOf(keywords, 'minItems'))],
        ['most', listAt(limitOf(keywords, 'maxItems'))],
    );
}

/**
 * Whether a value holds something that identifies another record.
 *
 * @param schemas - Reads the schemas of the document.
 * @param node - The schema of the value.
 * @param depth - How many objects are around it.
 * @returns `true` when it does, or when it is nested too deeply to tell.
 */
function pointsElsewhere(schemas: SchemaReader, node: unknown, depth: number): boolean {
    const merged = schemas.merged(node);
    if (merged === undefined || depth >= DEEPEST) {
        return depth >= DEEPEST;
    }
    const inside = [...merged.properties];
    return (
        inside.some(
            ([field, property]) =>
                identifies(field) || pointsElsewhere(schemas, property, depth + 1),
        ) ||
        (merged.types[0] === 'array' &&
            pointsElsewhere(schemas, merged.keywords['items'], depth + 1))
    );
}

/**
 * Makes objects with one field at a limit.
 *
 * @param context - The document and the values to start from.
 * @param node - The schema of the object.
 * @param path - The path to the field.
 * @param depth - How many objects are around it.
 * @returns The values, or nothing when no valid object can be made to start from.
 */
function objectsOf(
    context: ISampleContext,
    node: unknown,
    path: string,
    depth: number,
): readonly TLimitValue[] {
    return pointsElsewhere(context.schemas, node, depth)
        ? []
        : changedObjects(
              sampleFields(context, node),
              fieldsOf(context, node, `${path}.`, depth + 1),
          );
}
