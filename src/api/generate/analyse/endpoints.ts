// Groups operations into endpoints, and works out what each endpoint lists and which fields of its
// items the API can filter on.

import type { IEndpointList, TEndpointMethod } from '../../types/index.ts';
import type { TSpecVersion } from '../spec/detect-version.ts';
import type { TJsonObject } from '../spec/json.ts';
import {
    operationShapes,
    type IOperationShape,
    type IParameterShape,
    type IOperationInfo,
} from './operations/index.ts';
import { SchemaReader } from './SchemaReader.ts';

/** The operations behind one HTTP method of an endpoint. */
interface IEndpointFormInfo {
    /** The operation on the endpoint's own path. */
    collection?: IOperationInfo;
    /** The operation on one item of the endpoint. */
    item?: IOperationInfo;
}

/**
 * One endpoint, as the emitter needs to know it.
 *
 * @internal
 */
export interface IEndpointInfo {
    /** The endpoint's path in the schema, such as `/users`. */
    readonly path: string;
    /** The operations behind each HTTP method, in document order. */
    readonly methods: ReadonlyMap<TEndpointMethod, Readonly<IEndpointFormInfo>>;
    /** What `GET` lists, when it lists objects. */
    readonly list?: IEndpointList;
    /** Whether the endpoint holds one thing, such as `/settings`, rather than a collection. */
    readonly isSingle: boolean;
}

/**
 * The result of grouping operations into endpoints.
 *
 * @internal
 */
export interface IEndpointGrouping {
    /** The endpoints, in document order. */
    readonly endpoints: readonly IEndpointInfo[];
    /** Forms that were left out, and lists that could not be told apart. */
    readonly warnings: readonly string[];
}

/**
 * A path that ends in one whole parameter, with or without a trailing slash.
 *
 * @internal
 */
const ITEM_PATH = /^(?<parent>.*)\/\{[^{}/]+\}(?<slash>\/?)$/u;

/**
 * Property names that commonly hold the items of a wrapped list.
 *
 * @internal
 */
const WRAPPER_KEY = /^(?:content|data|entries|items|list|records|results|rows|values|_embedded)$/iu;

/**
 * Splits a path into its endpoint and whether it addresses one item of it.
 *
 * @param path - The path pattern.
 * @returns The endpoint's path, and `true` for an item.
 *
 * @internal
 */
export function endpointOf(path: string): {
    /** The endpoint's path. */
    readonly path: string;
    /** Whether the path addresses one item of the endpoint. */
    readonly isItem: boolean;
} {
    const groups = ITEM_PATH.exec(path)?.groups;
    if (groups === undefined) {
        return { path, isItem: false };
    }
    const parent = `${groups['parent'] ?? ''}${groups['slash'] ?? ''}`;
    return { path: parent === '' ? '/' : parent, isItem: true };
}

/**
 * Finds where a `GET` response holds its items.
 *
 * @remarks
 * A wrapper counts only when something else says that the endpoint is a collection: it has items
 * or accepts new ones, or the property is named like a list or like the path. Otherwise the roles
 * of `/me` would make it look like a list of roles.
 *
 * @param schemas - Reads the schemas of the document.
 * @param path - The endpoint's path.
 * @param response - The response schema.
 * @param isCollection - Whether the endpoint has an item path or a `POST`.
 * @returns The item schema and the property that holds the items; `candidates` when there are
 *   several such properties; `undefined` when it lists no objects.
 */
function findItems(
    schemas: SchemaReader,
    path: string,
    response: unknown,
    isCollection: boolean,
):
    | { readonly items: unknown; readonly key?: string }
    | { readonly candidates: readonly string[] }
    | undefined {
    const direct = schemas.items(response);
    if (direct !== undefined) {
        return schemas.isObject(direct) ? { items: direct } : undefined;
    }
    const segments = path.toLowerCase().split('/');
    const lists = [...schemas.properties(response)].flatMap(([key, property]) => {
        const items = schemas.items(property);
        return items !== undefined && schemas.isObject(items) ? [{ key, items }] : [];
    });
    const named = lists.filter(
        ({ key }) => WRAPPER_KEY.test(key) || segments.includes(key.toLowerCase()),
    );
    const [only, ...others] = named.length === 1 || !isCollection ? named : lists;
    if (only === undefined) {
        return undefined;
    }
    return others.length === 0 ? only : { candidates: [only, ...others].map(({ key }) => key) };
}

/**
 * Groups the operations of a normalised document into endpoints.
 *
 * @param document - The normalised document.
 * @param version - The specification family.
 * @param operations - Every operation of the document.
 * @returns The endpoints and any warnings.
 *
 * @internal
 */
export function groupEndpoints(
    document: TJsonObject,
    version: TSpecVersion,
    operations: readonly IOperationInfo[],
): IEndpointGrouping {
    const warnings: string[] = [];
    const schemas = new SchemaReader(document);
    const shapes = operationShapes(document, version);
    const grouped = new Map<string, Map<TEndpointMethod, IEndpointFormInfo>>();
    for (const operation of operations) {
        const { path, isItem } = endpointOf(operation.path);
        const methods = grouped.get(path) ?? new Map<TEndpointMethod, IEndpointFormInfo>();
        grouped.set(path, methods);
        const method = lowerCase(operation.method);
        const forms = methods.get(method) ?? {};
        methods.set(method, forms);
        const form = isItem ? 'item' : 'collection';
        const taken = forms[form];
        if (taken !== undefined) {
            warnings.push(
                `endpoint "${path}" uses ${taken.method} ${taken.path} for ${method}(id); call ${operation.id} for ${operation.method} ${operation.path}.`,
            );
            continue;
        }
        forms[form] = operation;
    }
    const endpoints = [...grouped].map(([path, methods]): IEndpointInfo => {
        dropLookalikes(schemas, path, methods, shapes, warnings);
        const listed = shapes.get(methods.get('get')?.collection?.id ?? '');
        return describeEndpoint(schemas, path, methods, listed, warnings);
    });
    return { endpoints, warnings };
}

/**
 * Drops the item form of each method whose two forms could not be told apart: the collection's
 * takes a plain value as its body, and the item's a plain value as its identifier.
 *
 * @param schemas - Reads the schemas of the document.
 * @param path - The endpoint's path.
 * @param methods - The operations behind each HTTP method, changed in place.
 * @param shapes - The shape of every operation, by id.
 * @param warnings - Receives a warning for each form that is dropped.
 */
function dropLookalikes(
    schemas: SchemaReader,
    path: string,
    methods: ReadonlyMap<TEndpointMethod, IEndpointFormInfo>,
    shapes: ReadonlyMap<string, IOperationShape>,
    warnings: string[],
): void {
    for (const [method, forms] of methods) {
        const { collection, item } = forms;
        // An endpoint whose own path has parameters takes its identifiers before any body.
        if (collection === undefined || item === undefined || collection.path.includes('{')) {
            continue;
        }
        if (schemas.scalar(shapes.get(collection.id)?.body?.schema) !== undefined) {
            delete forms.item;
            warnings.push(
                `endpoint "${path}" has no ${method}(id): it would look the same as ${method}(body), whose body is a plain value. Call ${item.id} instead.`,
            );
        }
    }
}

/**
 * Works out what an endpoint lists.
 *
 * @param schemas - Reads the schemas of the document.
 * @param path - The endpoint's path.
 * @param methods - The operations behind each HTTP method.
 * @param shape - The shape of the endpoint's own `GET`, when it has one.
 * @param warnings - Receives a warning when the list cannot be told apart.
 * @returns The endpoint.
 */
function describeEndpoint(
    schemas: SchemaReader,
    path: string,
    methods: ReadonlyMap<TEndpointMethod, IEndpointFormInfo>,
    shape: IOperationShape | undefined,
    warnings: string[],
): IEndpointInfo {
    if (shape?.response === undefined) {
        return { path, methods, isSingle: false };
    }
    const hasItems = [...methods.values()].some((forms) => forms.item !== undefined);
    const isCollection = hasItems || methods.get('post')?.collection !== undefined;
    const found = findItems(schemas, path, shape.response, isCollection);
    if (found === undefined) {
        const isSingle = !hasItems && schemas.items(shape.response) === undefined;
        return { path, methods, isSingle };
    }
    if ('candidates' in found) {
        warnings.push(
            `endpoint "${path}" has no filterBy: its response has several lists (${found.candidates.join(', ')}).`,
        );
        return { path, methods, isSingle: false };
    }
    const query = sendableFields(schemas, found.items, shape.parameters);
    const key = found.key === undefined ? {} : { key: found.key };
    return { path, methods, isSingle: false, list: { ...key, query } };
}

/**
 * Names the fields of an item that the API can filter on.
 *
 * @param schemas - Reads the schemas of the document.
 * @param item - The schema of an item.
 * @param parameters - The parameters of the operation that lists the items.
 * @returns The names that a field and a parameter share, when the parameter can carry the field.
 */
function sendableFields(
    schemas: SchemaReader,
    item: unknown,
    parameters: readonly IParameterShape[],
): string[] {
    const properties = schemas.properties(item);
    return parameters
        .filter(
            ({ place, name, schema }) =>
                place === 'query' && schemas.accepts(properties.get(name), schema),
        )
        .map(({ name }) => name);
}

/**
 * Lower-cases an HTTP method, keeping its literal type.
 *
 * @typeParam TMethod - The method.
 * @param method - The method.
 * @returns The method in lower case.
 */
function lowerCase<TMethod extends string>(method: TMethod): Lowercase<TMethod> {
    // `toLowerCase` is typed to return `string`; this is what it does to a literal.
    return method.toLowerCase() as Lowercase<TMethod>;
}
