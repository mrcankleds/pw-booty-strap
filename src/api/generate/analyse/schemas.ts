// Reads JSON schemas of a document: what kind of value one describes, whatever way it is written.

import { childRecord, followRef, isRecord, type TJsonObject } from '../spec/json.ts';

/**
 * The scalar type of a schema, with its allowed values when it lists them.
 *
 * @internal
 */
export interface IScalarSchema {
    /** The JSON type, such as `string`. */
    readonly type: string;
    /** The format, such as `date`. */
    readonly format: unknown;
    /** The allowed values. */
    readonly values: readonly unknown[] | undefined;
}

/**
 * Follows a chain of references to the schema at its end.
 *
 * @param document - The whole document.
 * @param node - The schema, which may be a reference.
 * @returns The schema, or `undefined` when the chain loops or ends in something else.
 */
function schemaAt(document: TJsonObject, node: unknown): TJsonObject | undefined {
    const seen = new Set<unknown>();
    let current = node;
    while (isRecord(current) && typeof current['$ref'] === 'string') {
        if (seen.has(current)) {
            return undefined;
        }
        seen.add(current);
        current = followRef(document, current);
    }
    return isRecord(current) ? current : undefined;
}

/**
 * Removes the `null` alternative of a nullable schema, however the document writes it.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @param seen - The schemas already visited, which stops a loop.
 * @returns The JSON types of the schema without `null`, and the schema that they describe, or
 *   `undefined` when there is none because the schema only refers to itself.
 */
function withoutNull(
    document: TJsonObject,
    node: unknown,
    seen = new Set<TJsonObject>(),
): { readonly schema: TJsonObject; readonly types: readonly unknown[] } | undefined {
    const schema = schemaAt(document, node);
    if (schema === undefined || seen.has(schema)) {
        return undefined;
    }
    seen.add(schema);
    for (const key of ['anyOf', 'oneOf']) {
        const alternatives: unknown = schema[key];
        if (Array.isArray(alternatives)) {
            const others = alternatives.filter(
                (entry: unknown) => schemaAt(document, entry)?.['type'] !== 'null',
            );
            if (others.length === 1 && others.length < alternatives.length) {
                return withoutNull(document, others[0], seen);
            }
        }
    }
    const type: unknown = schema['type'];
    const types: readonly unknown[] = Array.isArray(type) ? type : type === undefined ? [] : [type];
    return { schema, types: types.filter((entry) => entry !== 'null') };
}

/**
 * Finds the name of a schema that the document declares for others to refer to.
 *
 * @param document - The whole document.
 * @param schema - The schema.
 * @returns Its name, or `undefined` for a schema that is written where it is used.
 *
 * @internal
 */
export function componentNameOf(document: TJsonObject, schema: unknown): string | undefined {
    const components = childRecord(document, 'components');
    const schemas =
        (components && childRecord(components, 'schemas')) ?? childRecord(document, 'definitions');
    return Object.entries(schemas ?? {}).find(([, entry]) => entry === schema)?.[0];
}

/**
 * Finds the schema that a value has to satisfy: the one that is referred to, also from a nullable
 * schema or from a wrapper that only adds a description around one reference.
 *
 * @param document - The whole document.
 * @param node - The schema, which may be a reference.
 * @returns The schema, which is the same object wherever it is referred to.
 *
 * @internal
 */
export function targetOf(document: TJsonObject, node: unknown): TJsonObject | undefined {
    const seen = new Set<TJsonObject>();
    let schema = withoutNull(document, node)?.schema;
    while (schema !== undefined && !seen.has(schema) && isWrapper(document, schema)) {
        seen.add(schema);
        schema = withoutNull(document, [schema['allOf']].flat()[0])?.schema;
    }
    return schema;
}

/**
 * Whether a schema only wraps another in `allOf`.
 *
 * @param document - The whole document.
 * @param schema - The schema.
 * @returns `true` for an unnamed schema with one part and no properties of its own.
 */
function isWrapper(document: TJsonObject, schema: TJsonObject): boolean {
    const parts: unknown = schema['allOf'];
    return (
        Array.isArray(parts) &&
        parts.length === 1 &&
        schema['properties'] === undefined &&
        componentNameOf(document, schema) === undefined
    );
}

/**
 * Collects the properties of an object schema, including those it takes from `allOf`.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @param seen - The schemas already visited, which stops a loop.
 * @returns The property schemas by name.
 *
 * @internal
 */
export function propertiesOf(
    document: TJsonObject,
    node: unknown,
    seen = new Set<TJsonObject>(),
): Map<string, unknown> {
    const schema = withoutNull(document, node)?.schema;
    const properties = new Map<string, unknown>();
    if (schema === undefined || seen.has(schema)) {
        return properties;
    }
    seen.add(schema);
    const parts: unknown = schema['allOf'];
    for (const part of Array.isArray(parts) ? parts : []) {
        for (const [name, property] of propertiesOf(document, part, seen)) {
            properties.set(name, property);
        }
    }
    for (const [name, property] of Object.entries(childRecord(schema, 'properties') ?? {})) {
        properties.set(name, property);
    }
    return properties;
}

/**
 * A schema with everything that it takes from `allOf`.
 *
 * @internal
 */
export interface IMergedSchema {
    /** The JSON types that it allows, apart from `null`. Worked out when the schema names none. */
    readonly types: readonly unknown[];
    /** Its keywords, such as `minLength`. */
    readonly keywords: TJsonObject;
    /** Its properties, by name. */
    readonly properties: ReadonlyMap<string, unknown>;
    /** The names of the properties that must be there. */
    readonly required: ReadonlySet<string>;
}

/** The keywords that belong to one type, for schemas that do not name their type. */
const TYPE_KEYWORDS: readonly (readonly [keyword: string, type: string])[] = [
    ['properties', 'object'],
    ['additionalProperties', 'object'],
    ['items', 'array'],
    ['pattern', 'string'],
    ['minLength', 'string'],
    ['maxLength', 'string'],
    ['format', 'string'],
    ['minimum', 'number'],
    ['maximum', 'number'],
];

/**
 * Merges a schema with the parts of its `allOf`.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @param seen - The schemas already visited, which stops a loop.
 * @returns The merged schema, or `undefined` when there is none.
 *
 * @internal
 */
export function mergedSchema(
    document: TJsonObject,
    node: unknown,
    seen = new Set<TJsonObject>(),
): IMergedSchema | undefined {
    const found = withoutNull(document, node);
    if (found === undefined || seen.has(found.schema)) {
        return undefined;
    }
    const { schema } = found;
    seen.add(schema);
    const { allOf: parts, ...own } = schema;
    const merged = (Array.isArray(parts) ? parts : []).flatMap(
        (part: unknown) => mergedSchema(document, part, seen) ?? [],
    );
    const keywords = [...merged.map((part) => part.keywords), own].reduce<TJsonObject>(
        (all, part) => ({ ...all, ...part }),
        {},
    );
    const names: unknown = own['required'];
    const required = new Set([
        ...merged.flatMap((part) => [...part.required]),
        ...(Array.isArray(names) ? names.filter((name) => typeof name === 'string') : []),
    ]);
    const inferred = TYPE_KEYWORDS.find(([keyword]) => keyword in keywords)?.[1];
    const types =
        [found.types, ...merged.map((part) => part.types)].find((list) => list.length > 0) ??
        (inferred === undefined ? [] : [inferred]);
    return { types, keywords, properties: propertiesOf(document, node), required };
}

/**
 * Reads an annotation of a schema, such as `readOnly`, which may be beside a reference or behind it.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @param key - The annotation.
 * @returns Its value, or `undefined`.
 *
 * @internal
 */
export function annotationOf(document: TJsonObject, node: unknown, key: string): unknown {
    const own = isRecord(node) ? node[key] : undefined;
    return own ?? mergedSchema(document, node)?.keywords[key];
}

/**
 * Whether a schema describes an object, or a choice between objects.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @param seen - The schemas already visited, which stops a loop.
 * @returns `true` for objects.
 *
 * @internal
 */
export function isObjectSchema(
    document: TJsonObject,
    node: unknown,
    seen = new Set<TJsonObject>(),
): boolean {
    const found = withoutNull(document, node);
    if (found === undefined || seen.has(found.schema)) {
        return false;
    }
    const { schema, types } = found;
    seen.add(schema);
    if (types.length > 0 || childRecord(schema, 'properties') !== undefined) {
        return types.every((type) => type === 'object');
    }
    const isObject = (part: unknown): boolean => isObjectSchema(document, part, seen);
    const all: unknown = schema['allOf'];
    const choice: unknown = schema['oneOf'] ?? schema['anyOf'];
    return Array.isArray(all)
        ? all.some(isObject)
        : Array.isArray(choice) && choice.length > 0 && choice.every(isObject);
}

/**
 * Reads the item schema of an array schema.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns The item schema, `null` for an array that does not describe its items, or `undefined`
 *   when the schema is not an array.
 *
 * @internal
 */
export function arrayItems(document: TJsonObject, node: unknown): unknown {
    const found = withoutNull(document, node);
    return found?.types.length === 1 && found.types[0] === 'array'
        ? (found.schema['items'] ?? null)
        : undefined;
}

/**
 * Reads the scalar type of a schema.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns The type, or `undefined` when the schema is not exactly one scalar type.
 *
 * @internal
 */
export function scalarOf(document: TJsonObject, node: unknown): IScalarSchema | undefined {
    const found = withoutNull(document, node);
    const type = found?.types[0];
    if (
        found?.types.length !== 1 ||
        typeof type !== 'string' ||
        !['string', 'number', 'integer', 'boolean'].includes(type)
    ) {
        return undefined;
    }
    const { schema } = found;
    return { type, format: schema['format'], values: allowedValues(schema) };
}

/**
 * Lists the values that a schema allows, when it names them.
 *
 * @param keywords - The keywords of the schema.
 * @returns The values without `null`, or `undefined` when any value of the type is allowed.
 *
 * @internal
 */
export function allowedValues(keywords: TJsonObject): readonly unknown[] | undefined {
    const values: unknown = 'const' in keywords ? [keywords['const']] : keywords['enum'];
    return Array.isArray(values) ? values.filter((value) => value !== null) : undefined;
}

/**
 * Whether a query parameter can carry every value of a field with the same name.
 *
 * @param document - The whole document.
 * @param field - The schema of the field.
 * @param parameter - The schema of the parameter.
 * @returns `true` when the types and formats agree, and the parameter allows all of the field's
 *   values.
 *
 * @internal
 */
export function accepts(document: TJsonObject, field: unknown, parameter: unknown): boolean {
    const from = scalarOf(document, field);
    const to = scalarOf(document, parameter);
    if (from === undefined || to === undefined) {
        return false;
    }
    const { values } = to;
    return (
        from.type === to.type &&
        from.format === to.format &&
        (values === undefined || from.values?.every((value) => values.includes(value)) === true)
    );
}
