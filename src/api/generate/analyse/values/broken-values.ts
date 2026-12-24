// Breaks the rules of a request body one at a time, so that generated tests can check that the API
// refuses each of them.

import { allowedValues, mergedSchema } from '../schemas.ts';
import type { TJsonObject } from '../../spec/json.ts';
import { literal, quote } from '../../../../generate/index.ts';
import { changedObjects, sendableFields, type ISchemaValue } from './object-fields.ts';
import { limitOf, rangeOf } from './sample-ranges.ts';
import { patternTest } from './sample-texts.ts';
import { sampleFields, sampleOf, type ISampleContext } from './sample-values.ts';

/**
 * A change to a valid body that breaks one rule.
 *
 * @internal
 */
export interface IBrokenField {
    /** What is wrong, to follow a route in a test's title, such as `without name`. */
    readonly problem: string;
    /** The field of the body to change. */
    readonly field: string;
    /** The source of its new value. */
    readonly code: string;
}

/** A value that breaks one rule of a schema. */
interface IBrokenValue {
    /** What is wrong. */
    readonly problem: string;
    /** The value as source text. */
    readonly code: string;
}

/** The longest text or list that is made to be too long. */
const LONGEST = 100_000;

/** A value of the wrong type for each type. Text that is not a number, so that nothing converts it. */
const WRONG_TYPES: Readonly<Record<string, readonly [name: string, code: string]>> = {
    string: ['an object', '{}'],
    number: ['text', "'text'"],
    integer: ['text', "'text'"],
    boolean: ['text', "'text'"],
    object: ['text', "'text'"],
    array: ['text', "'text'"],
};

/** The formats that a value can clearly not have. */
const CHECKED_FORMATS: ReadonlySet<unknown> = new Set([
    'date',
    'date-time',
    'email',
    'uuid',
    'uri',
    'ipv4',
    'ipv6',
]);

/** Texts to try until one does not match a pattern. */
const MISMATCHES = ['!', '~~~', 'x', '0', ' ', '!!!!!!!!!!'] as const;

/**
 * Lists the changes that each break one rule of an object: a required field that is left out, and
 * a value with the wrong type, size, length, pattern or format.
 *
 * @param context - The document and the values to start from.
 * @param node - The schema of the body.
 * @returns The changes, in the order of the fields. Fields that only the server sets have none.
 *
 * @internal
 */
export function brokenFields(context: ISampleContext, node: unknown): readonly IBrokenField[] {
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
): readonly IBrokenField[] {
    return sendableFields(context.document, node, prefix, depth).flatMap((sent) => {
        const { field, path, isRequired } = sent;
        const absent = isRequired ? [{ problem: `without ${path}`, field, code: 'undefined' }] : [];
        const wrong = valuesOf(context, sent, depth).map((value) => ({ ...value, field }));
        return [...absent, ...wrong];
    });
}

/**
 * Lists the values that each break one rule of a field.
 *
 * @param context - The document and the values to start from.
 * @param value - The field, or an item of a list.
 * @param depth - How many objects are around it.
 * @returns The values.
 */
function valuesOf(
    context: ISampleContext,
    value: ISchemaValue,
    depth: number,
): readonly IBrokenValue[] {
    const { path, property, merged } = value;
    const type = merged?.types.length === 1 ? merged.types[0] : undefined;
    if (merged === undefined || typeof type !== 'string') {
        return [];
    }
    const [name = '', code] = WRONG_TYPES[type] ?? [];
    return code === undefined
        ? []
        : [
              { problem: `with ${path} as ${name}`, code },
              ...rulesOf(context, property, merged.keywords, type, path, depth),
          ];
}

/**
 * Lists the values that have the right type but break another rule.
 *
 * @param context - The document and the values to start from.
 * @param node - The schema of the field.
 * @param keywords - Its keywords.
 * @param type - Its type.
 * @param path - The path to the field, for the descriptions.
 * @param depth - How many objects are around it.
 * @returns The values.
 */
function rulesOf(
    context: ISampleContext,
    node: unknown,
    keywords: TJsonObject,
    type: string,
    path: string,
    depth: number,
): readonly IBrokenValue[] {
    const allowed = allowedValues(keywords);
    if (allowed !== undefined) {
        return notAllowed(allowed, path);
    }
    switch (type) {
        case 'string':
            return brokenTexts(keywords, path);
        case 'integer':
        case 'number':
            return brokenNumbers(keywords, path, type === 'integer');
        case 'array':
            return brokenLists(context, keywords, path, depth);
        case 'object':
            return brokenObjects(context, node, path, depth);
        default:
            return [];
    }
}

/**
 * Makes a value that a list of allowed values does not have.
 *
 * @param allowed - The allowed values.
 * @param path - The path to the field.
 * @returns The value, or nothing when the allowed values are neither text nor numbers.
 */
function notAllowed(allowed: readonly unknown[], path: string): readonly IBrokenValue[] {
    const problem = `with ${path} not one of the allowed values`;
    const numbers = allowed.filter((value) => typeof value === 'number');
    if (numbers.length > 0) {
        return [{ problem, code: literal(Math.max(...numbers) + 1) }];
    }
    const isText = allowed.some((value) => typeof value === 'string');
    return isText && !allowed.includes('not-allowed') ? [{ problem, code: "'not-allowed'" }] : [];
}

/**
 * Makes texts with the wrong length, pattern or format.
 *
 * @param keywords - The keywords of the schema.
 * @param path - The path to the field.
 * @returns The values.
 */
function brokenTexts(keywords: TJsonObject, path: string): readonly IBrokenValue[] {
    const shortest = limitOf(keywords, 'minLength') ?? 0;
    const longest = limitOf(keywords, 'maxLength') ?? Infinity;
    const { format, pattern } = keywords;
    const values: IBrokenValue[] = [];
    if (shortest > 0 && shortest <= LONGEST) {
        values.push({ problem: `with ${path} too short`, code: repeated(shortest - 1) });
    }
    if (longest < LONGEST) {
        values.push({ problem: `with ${path} too long`, code: repeated(longest + 1) });
    }
    if (typeof pattern === 'string') {
        const matches = patternTest(pattern);
        const text = MISMATCHES.find(
            (candidate) =>
                candidate.length >= shortest && candidate.length <= longest && !matches(candidate),
        );
        if (text !== undefined) {
            values.push({ problem: `with ${path} not matching its pattern`, code: quote(text) });
        }
    }
    if (typeof format === 'string' && CHECKED_FORMATS.has(format)) {
        values.push({ problem: `with ${path} not a valid ${format}`, code: "'not-valid'" });
    }
    return values;
}

/**
 * Writes a text of a given length.
 *
 * @param length - The number of characters.
 * @returns The text, or a call that makes it when it is long.
 */
function repeated(length: number): string {
    return length <= 20 ? quote('x'.repeat(length)) : `'x'.repeat(${String(length)})`;
}

/**
 * Whether a limit is small enough that one more is another number.
 *
 * @param limit - The limit, if there is one.
 * @returns `true` when a number just outside it can be written.
 */
function isExact(limit: number | undefined): limit is number {
    return limit !== undefined && Number.isSafeInteger(Math.trunc(limit));
}

/**
 * Makes numbers outside the range, or between two allowed values.
 *
 * @param keywords - The keywords of the schema.
 * @param path - The path to the field.
 * @param isWhole - Whether only whole numbers are allowed.
 * @returns The values.
 */
function brokenNumbers(
    keywords: TJsonObject,
    path: string,
    isWhole: boolean,
): readonly IBrokenValue[] {
    const { low, high, step } = rangeOf(keywords);
    const values: IBrokenValue[] = [];
    if (isWhole) {
        values.push({ problem: `with ${path} as a fraction`, code: literal((low ?? 1) + 0.5) });
    }
    if (isExact(low)) {
        values.push({ problem: `with ${path} too small`, code: literal(low - step) });
    }
    if (isExact(high)) {
        values.push({ problem: `with ${path} too large`, code: literal(high + step) });
    }
    if (limitOf(keywords, 'multipleOf') !== undefined && !(isWhole && step === 1)) {
        const between = Math.ceil((low ?? step) / step) * step + step / 2;
        values.push({
            problem: `with ${path} not a multiple of ${String(step)}`,
            code: literal(Number(between.toPrecision(15))),
        });
    }
    return values;
}

/**
 * Makes lists with too few or too many items, or with one item that breaks a rule.
 *
 * @param context - The document and the values to start from.
 * @param keywords - The keywords of the schema.
 * @param path - The path to the field.
 * @param depth - How many objects are around it.
 * @returns The values.
 */
function brokenLists(
    context: ISampleContext,
    keywords: TJsonObject,
    path: string,
    depth: number,
): readonly IBrokenValue[] {
    const fewest = limitOf(keywords, 'minItems') ?? 0;
    const values: IBrokenValue[] = [];
    if (fewest > 0) {
        values.push({ problem: `with ${path} holding too few items`, code: '[]' });
    }
    const most = limitOf(keywords, 'maxItems') ?? Infinity;
    const inside = { ...context, depth: depth + 1 };
    const item = most < LONGEST ? sampleOf(inside, keywords['items'] ?? {}, path) : undefined;
    if (item !== undefined) {
        values.push({
            problem: `with ${path} holding too many items`,
            code: `Array.from({ length: ${String(most + 1)} }, () => (${item}))`,
        });
    }
    if (fewest <= 1 && most >= 1) {
        const property = keywords['items'];
        const merged = mergedSchema(context.document, property);
        const items = valuesOf(context, { path: `${path}[0]`, property, merged }, depth + 1);
        values.push(...items.map(({ problem, code }) => ({ problem, code: `[${code}]` })));
    }
    return values;
}

/**
 * Makes objects with one field that breaks a rule.
 *
 * @param context - The document and the values to start from.
 * @param node - The schema of the object.
 * @param path - The path to the field.
 * @param depth - How many objects are around it.
 * @returns The values, or nothing when no valid object can be made to start from.
 */
function brokenObjects(
    context: ISampleContext,
    node: unknown,
    path: string,
    depth: number,
): readonly IBrokenValue[] {
    return changedObjects(
        sampleFields({ ...context, depth: depth + 1, needsAll: true }, node),
        fieldsOf(context, node, `${path}.`, depth + 1),
    );
}
