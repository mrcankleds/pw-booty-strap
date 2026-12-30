// Makes up valid values for a schema, as TypeScript source, so that generated tests can send them.

import { isRecord, type TJsonObject } from '../../../spec/json.ts';
import { splitWords } from '../../normalise/index.ts';
import {
    allowedValues,
    annotationOf,
    mergedSchema,
    targetOf,
    type IMergedSchema,
} from '../../schemas.ts';
import { literal } from '../../../../../generate/index.ts';
import { objectCode, type ISampleFields } from '../object-fields.ts';
import { discriminatorName, inherited, labelled } from './sample-discriminator.ts';
import { fileCode, isFile } from './sample-files.ts';
import { limitOf, numberOf } from './sample-ranges.ts';
import { textOf, uniqueCode } from './sample-texts.ts';

/**
 * What to make a value from.
 *
 * @internal
 */
export interface ISampleContext {
    /** The whole document. */
    readonly document: TJsonObject;
    /** Which of several valid values to take: `0` for a new item, `1` for what it changes to. */
    readonly variant: number;
    /** The schemas around this one. A value that needs itself cannot be made. */
    readonly around?: readonly unknown[];
    /** How many objects are around the value that `around` does not name. */
    readonly depth?: number | undefined;
    /** Whether the fields are of no use without every required one, so that one missing is enough. */
    readonly needsAll?: boolean;
    /** The field of the body that holds the identifier of the record itself. */
    readonly own?: string | undefined;
    /**
     * The media types of the files that the body can carry, by the name of the field, where they are
     * known. Without it, the body is JSON and carries none.
     */
    readonly files?: ReadonlyMap<string, string> | undefined;
}

/** Names of fields that are often unique, so an example of one is only used as a start. */
const UNIQUE_NAME = /(?:^|[a-z_-])(?:name|title|e-?mail|login|slug|handle)$/iu;

/**
 * How many schemas inside one another are filled in completely when they do not say what they
 * require: a body, a list in it and the items of that list. Without a limit, a dozen schemas that
 * refer to each other would take minutes and make a sample of many megabytes.
 */
const FULL_DEPTH = 3;

/** Words at the end of a name that say that a field identifies a record. */
const IDENTIFYING: ReadonlySet<string> = new Set(['guid', 'id', 'ids', 'uuid']);

/** Names that a record uses for its own identifier. */
const OWN_NAMES: ReadonlySet<string> = new Set(['guid', 'id', 'uuid']);

/**
 * Makes a valid value for a schema.
 *
 * @remarks
 * An example, a default and the allowed values come first, because they say what the API really
 * expects. Otherwise the value follows from the type, the format and the limits.
 *
 * @param context - What to make it from.
 * @param node - The schema.
 * @param name - The name of the field, which text values start with.
 * @param example - An example from around the schema.
 * @returns The value as source text, or `undefined` when none can be made with certainty.
 *
 * @internal
 */
export function sampleOf(
    context: ISampleContext,
    node: unknown,
    name: string,
    example?: unknown,
): string | undefined {
    const around = context.around ?? [];
    const merged = mergedSchema(context.document, node);
    const target = targetOf(context.document, node);
    if (merged === undefined || around.includes(target)) {
        return undefined;
    }
    const { files } = context;
    if (isFile(merged.keywords, files)) {
        return fileCode(merged.keywords, files.get(name), name);
    }
    const allowed = allowedValues(merged.keywords);
    if (allowed !== undefined) {
        return allowedCode(allowed, context.variant);
    }
    if (merged.types[0] === 'object') {
        return wholeObject(sampleFields({ ...context, needsAll: true }, node, example));
    }
    const given = example ?? givenExample(context.document, node);
    return given === undefined || given === null
        ? madeUp({ ...context, around: [...around, target] }, merged, name)
        : exampleCode(context, merged, name, given);
}

/**
 * Writes one of the only values that a schema allows.
 *
 * @param allowed - The values.
 * @param variant - Which one to take.
 * @returns The value as source text, or `undefined` when there is none.
 */
function allowedCode(allowed: readonly unknown[], variant: number): string | undefined {
    const value = allowed[variant % allowed.length];
    return value === undefined ? undefined : literal(value);
}

/**
 * Writes an object, if every field that it needs has a value.
 *
 * @param sample - The fields.
 * @returns The object as source text, or `undefined`.
 */
function wholeObject(sample: ISampleFields): string | undefined {
    return sample.missing.length > 0 ? undefined : objectCode(sample.fields);
}

/**
 * Makes a value that nothing in the document gives an example of.
 *
 * @param context - What to make it from.
 * @param schema - The schema, which is not an object.
 * @param name - The name of the field.
 * @returns The value as source text, or `undefined`.
 */
function madeUp(context: ISampleContext, schema: IMergedSchema, name: string): string | undefined {
    const { keywords, types } = schema;
    const choice: unknown = keywords['oneOf'] ?? keywords['anyOf'];
    if (Array.isArray(choice)) {
        return choiceOf(context, choice, keywords['discriminator'], name);
    }
    switch (types[0]) {
        case 'array': {
            const items = listOf(context, keywords, name);
            return items === undefined ? undefined : `[${items.join(', ')}]`;
        }
        case 'integer':
        case 'number':
            return numberOf(keywords, context.variant)?.toString();
        case 'boolean':
            return String(context.variant % 2 === 0);
        default:
            return textOf(keywords, name, context.variant);
    }
}

/**
 * Makes the fields of an object: those that are required, or all of them when the schema does not
 * say which are. A field that only the server sets is left out. When the object is a choice, the
 * fields are those of the first alternative that every value can be made for.
 *
 * @param context - What to make them from.
 * @param node - The schema of the object.
 * @param example - An example of the whole object.
 * @returns The fields.
 *
 * @internal
 */
export function sampleFields(
    context: ISampleContext,
    node: unknown,
    example?: unknown,
): ISampleFields {
    const { document } = context;
    const merged = mergedSchema(document, node);
    // Only its own choice: one that comes through `allOf` belongs to the schema that it extends.
    const target = targetOf(document, node);
    const choice: unknown = target?.['oneOf'] ?? target?.['anyOf'];
    return merged?.types[0] === 'object' && Array.isArray(choice)
        ? chosenFields(context, node, choice, example)
        : plainFields(context, node, example);
}

/**
 * Makes the fields of an object that is a choice: its shared properties with those of an alternative.
 *
 * @param context - What to make them from.
 * @param node - The schema of the object.
 * @param choice - The alternatives.
 * @param example - An example of the whole object.
 * @returns The fields of the first alternative without a missing one, or else of the first.
 */
function chosenFields(
    context: ISampleContext,
    node: unknown,
    choice: readonly unknown[],
    example: unknown,
): ISampleFields {
    const { document, around = [] } = context;
    const merged = mergedSchema(document, node);
    const shared = {
        type: 'object',
        properties: Object.fromEntries(merged?.properties ?? []),
        required: [...(merged?.required ?? [])],
    };
    const inner = { ...context, around: [...around, targetOf(document, node)] };
    const given = example ?? givenExample(document, node);
    const samples = choice
        .filter((alternative: unknown) => targetOf(document, alternative)?.['type'] !== 'null')
        .map((alternative: unknown) =>
            labelled(
                plainFields(inner, { allOf: [shared, alternative] }, given),
                merged?.keywords['discriminator'],
                alternative,
            ),
        );
    return (
        samples.find(({ missing }) => missing.length === 0) ??
        samples[0] ?? { fields: new Map(), missing: [] }
    );
}

/**
 * Makes the fields of an object that is not a choice.
 *
 * @param context - What to make them from.
 * @param node - The schema of the object.
 * @param example - An example of the whole object.
 * @returns The fields.
 */
function plainFields(context: ISampleContext, node: unknown, example: unknown): ISampleFields {
    const { document, variant, around = [], depth, own } = context;
    const examples = fieldExamples(document, node, example);
    const fields = new Map<string, string>();
    const missing: string[] = [];
    const inner = {
        document,
        variant,
        depth,
        around: [...around, targetOf(document, node)],
        // An object inside a form is sent as JSON.
        files: around.length === 0 ? context.files : undefined,
    };
    const sent = sentProperties(document, node, isBelowFullDepth(inner));
    for (const [name, property, isRequired] of sent) {
        // An example holds only its own fields: `constructor` must not come from `Object`.
        const sample = Object.hasOwn(examples, name) ? examples[name] : undefined;
        const make = name !== own && identifiesAnother(name) ? referenceCode : sampleOf;
        const code = make(inner, property, name, sample);
        if (code !== undefined) {
            fields.set(name, code);
        } else if (isRequired) {
            missing.push(name);
            if (endsSearch(context, property)) {
                break;
            }
        }
    }
    return inherited(document, node, { fields, missing });
}

/**
 * Reads the examples of an object's fields from an example of the whole object.
 *
 * @param document - The whole document.
 * @param node - The schema of the object.
 * @param example - An example from around the schema.
 * @returns The examples by field, which can be none.
 */
function fieldExamples(document: TJsonObject, node: unknown, example: unknown): TJsonObject {
    const given = example ?? givenExample(document, node);
    return isRecord(given) ? given : {};
}

/**
 * Whether the other fields of an object need not be tried after a required one had no value. Schemas
 * that require each other in circles have too many routes through them to try them all.
 *
 * @param context - What the object is made from.
 * @param node - The schema of the field without a value.
 * @returns `true` for an object or a list, in an object that is of no use without it.
 */
function endsSearch(context: ISampleContext, node: unknown): boolean {
    const type = mergedSchema(context.document, node)?.types[0];
    return context.needsAll === true && (type === 'object' || type === 'array');
}

/**
 * Whether an object is so deep that only what it requires is sent.
 *
 * @param context - The context of its fields.
 * @returns `true` below {@link FULL_DEPTH}.
 */
function isBelowFullDepth(context: ISampleContext): boolean {
    return new Set(context.around).size + (context.depth ?? 0) > FULL_DEPTH;
}

/**
 * Makes the value of a field that identifies another record. Only the document can name one.
 *
 * @param context - What to make it from.
 * @param node - The schema of the field.
 * @param name - The name of the field.
 * @param example - An example from around the schema.
 * @returns The given value, the same for a change, or `[]` for a list that may be empty.
 */
function referenceCode(
    context: ISampleContext,
    node: unknown,
    name: string,
    example: unknown,
): string | undefined {
    // The next number after a given one may be no record.
    const code = sampleOf({ ...context, variant: 0 }, node, name, example);
    return code === '[]' || isGiven(context.document, node, example) ? code : undefined;
}

/**
 * Whether a field identifies a record.
 *
 * @param field - The name of the field.
 * @returns `true` for a name such as `orderId`.
 *
 * @internal
 */
export function identifies(field: string): boolean {
    return IDENTIFYING.has(splitWords(field).at(-1)?.toLowerCase() ?? '');
}

/**
 * Whether a field identifies some other record than the one that holds it.
 *
 * @param field - The name of the field.
 * @returns `true` for `orderId`, and `false` for `id`.
 */
function identifiesAnother(field: string): boolean {
    return identifies(field) && !OWN_NAMES.has(splitWords(field).join('').toLowerCase());
}

/**
 * Whether the document says which value a field has.
 *
 * @param document - The whole document.
 * @param node - The schema of the field.
 * @param example - An example from around the schema.
 * @returns `true` with an example, a default, a constant or allowed values.
 */
function isGiven(document: TJsonObject, node: unknown, example: unknown): boolean {
    const { keywords = {} } = mergedSchema(document, node) ?? {};
    return (example ?? givenExample(document, node) ?? allowedValues(keywords)) !== undefined;
}

/**
 * Lists the properties that a valid object is sent with.
 *
 * @param document - The whole document.
 * @param node - The schema of the object.
 * @param isDeep - Whether the object is so deep that only what it requires is sent.
 * @returns The name and schema of each, and whether it is required.
 */
function sentProperties(
    document: TJsonObject,
    node: unknown,
    isDeep: boolean,
): readonly (readonly [name: string, property: unknown, isRequired: boolean])[] {
    const merged = mergedSchema(document, node);
    if (merged === undefined) {
        return [];
    }
    const { properties, required } = merged;
    return [...(required.size === 0 && !isDeep ? properties.keys() : required)]
        .map((name) => [name, properties.get(name) ?? {}, required.has(name)] as const)
        .filter(([, property]) => annotationOf(document, property, 'readOnly') !== true);
}

/**
 * Reads the example or the default of a schema.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns The value, or `undefined`.
 *
 * @internal
 */
export function givenExample(document: TJsonObject, node: unknown): unknown {
    const examples = annotationOf(document, node, 'examples');
    return (
        annotationOf(document, node, 'example') ??
        (Array.isArray(examples) ? examples[0] : undefined) ??
        annotationOf(document, node, 'default')
    );
}

/**
 * Writes an example from the document. A number moves on for a change, and a name gets a unique
 * ending.
 *
 * @param context - Which value to take.
 * @param schema - The schema.
 * @param name - The name of the field.
 * @param example - The example.
 * @returns The value as source text.
 */
function exampleCode(
    context: ISampleContext,
    schema: IMergedSchema,
    name: string,
    example: unknown,
): string {
    const { keywords } = schema;
    if (typeof example === 'number' && context.variant > 0) {
        const next = numberOf({ ...keywords, minimum: example }, context.variant);
        return literal(next ?? example);
    }
    const { format, pattern } = keywords;
    const isUnique = format === 'email' || (format === undefined && UNIQUE_NAME.test(name));
    return typeof example === 'string' && pattern === undefined && isUnique
        ? uniqueCode(example, keywords)
        : literal(example);
}

/**
 * Makes a value for the first alternative that one can be made for.
 *
 * @param context - What to make it from.
 * @param choice - The alternatives.
 * @param discriminator - Says which property tells the alternatives apart.
 * @param name - The name of the field.
 * @returns The value as source text, or `undefined`.
 */
function choiceOf(
    context: ISampleContext,
    choice: readonly unknown[],
    discriminator: unknown,
    name: string,
): string | undefined {
    const property = discriminatorName(discriminator);
    for (const alternative of choice) {
        if (property === undefined) {
            const code = sampleOf(context, alternative, name);
            if (code !== undefined) {
                return code;
            }
            continue;
        }
        const sample = labelled(sampleFields(context, alternative), discriminator, alternative);
        if (sample.missing.length === 0) {
            return objectCode(sample.fields);
        }
    }
    return undefined;
}

/**
 * Makes a list with as few items as the schema allows. A list of files has at least one, because a form
 * does not send an empty list at all.
 *
 * @param context - What to make it from.
 * @param keywords - The keywords of the schema.
 * @param name - The name of the field.
 * @returns The source of each item, or `undefined` when they cannot be made.
 *
 * @internal
 */
export function listOf(
    context: ISampleContext,
    keywords: TJsonObject,
    name: string,
): readonly string[] | undefined {
    const item = mergedSchema(context.document, keywords['items']);
    const hasFiles = isFile(item?.keywords ?? {}, context.files);
    const count = Math.max(limitOf(keywords, 'minItems') ?? 0, hasFiles ? 1 : 0);
    if (count > 100) {
        return undefined;
    }
    const items: string[] = [];
    for (let index = 0; index < count; index += 1) {
        const variant = context.variant + index;
        const code = sampleOf({ ...context, variant }, keywords['items'] ?? {}, name);
        if (code === undefined) {
            return undefined;
        }
        items.push(code);
    }
    return items;
}
