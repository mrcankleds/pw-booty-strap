// Decides which requests create something that the API can also delete, and finds the identifiers of
// what they created. Nothing here sends a request or writes a file.

import { isRecord } from '../../../lib/values/index.ts';
import type { IAnswer } from '../../client/index.ts';
import { ownIdentifierKeys, wrapperIn } from '../../identifier-key.ts';
import { lastParameter, readTemplate } from '../../path-pattern.ts';
import type { IApiDefinition } from '../../types/index.ts';
import { fieldsOf } from '../pick.ts';

/**
 * The values of the path parameters that address one item, by name.
 *
 * @internal
 */
export type TIdentifiers = Readonly<Record<string, string>>;

/**
 * Where a created item belongs. This is all that is needed to delete it, given its identifiers.
 *
 * @internal
 */
export interface IPlace {
    /** The API's slug. */
    readonly api: string;
    /** The base URL that the request went to. */
    readonly baseUrl: string;
    /** The endpoint's path in the schema, such as `/users`. */
    readonly endpoint: string;
}

/**
 * The operation that deletes an item of an endpoint.
 *
 * @internal
 */
export interface IRemoval {
    /** The operation id. */
    readonly id: string;
    /** Its path, such as `/users/{id}`. */
    readonly path: string;
}

/**
 * A request that may create an item, or that deletes one.
 *
 * @internal
 */
export interface IMatchedCall {
    /** Where the item belongs. */
    readonly place: IPlace;
    /** What deletes it. */
    readonly removal: IRemoval;
    /** The identifiers that the request's own path gives: all of them for an item's path. */
    readonly known: TIdentifiers;
    /** The parameter that only the answer can tell, or `undefined` for a request to an item's path. */
    readonly missing: string | undefined;
}

/** The parts of an API that decide what is tracked. */
type TTrackedApi = Pick<IApiDefinition, 'baseUrl' | 'endpoints' | 'operations' | 'slug'>;

/** The methods that create or delete an item. */
const TRACKED_METHODS = ['POST', 'PUT', 'DELETE'] as const;

/**
 * Finds the operation behind one form of a method of an endpoint.
 *
 * @param definition - The API.
 * @param endpoint - The endpoint's path in the schema.
 * @param method - The method's lower-case name.
 * @param form - The endpoint itself, or one of its items.
 * @returns The operation and its path, if there is one.
 */
function operationAt(
    definition: Pick<IApiDefinition, 'endpoints' | 'operations'>,
    endpoint: string,
    method: string,
    form: 'collection' | 'item',
): IRemoval | undefined {
    // Read as unknown values: the type of an endpoint is lost when any API may be given.
    const endpoints: Readonly<Record<string, unknown>> = definition.endpoints ?? {};
    const methods = fieldsOf(fieldsOf(endpoints[endpoint])['methods']);
    const id = fieldsOf(methods[method])[form];
    if (typeof id !== 'string') {
        return undefined;
    }
    const path = definition.operations[id]?.path;
    return path === undefined ? undefined : { id, path };
}

/**
 * Finds the operation that deletes an item of an endpoint.
 *
 * @param definition - The API.
 * @param endpoint - The endpoint's path in the schema.
 * @returns The operation, or `undefined` when the endpoint has none.
 *
 * @internal
 */
export function removalOf(
    definition: Pick<IApiDefinition, 'endpoints' | 'operations'>,
    endpoint: string,
): IRemoval | undefined {
    return operationAt(definition, endpoint, 'delete', 'item');
}

/**
 * Finds an API by its slug, and the operation that deletes an item of one of its endpoints.
 *
 * @param definitions - The APIs by slug.
 * @param api - The slug.
 * @param endpoint - The endpoint's path in the schema.
 * @returns Both, or `undefined` when there is no such API or it cannot delete the endpoint's items.
 *
 * @internal
 */
export function removalIn(
    definitions: Readonly<Record<string, IApiDefinition>>,
    api: string,
    endpoint: string,
): { readonly definition: IApiDefinition; readonly removal: IRemoval } | undefined {
    const definition = Object.hasOwn(definitions, api) ? definitions[api] : undefined;
    const removal = definition === undefined ? undefined : removalOf(definition, endpoint);
    return definition === undefined || removal === undefined ? undefined : { definition, removal };
}

/** A request that creates or deletes items of an endpoint whose items can be deleted. */
interface IRoute {
    /** The request's method, in upper case. */
    readonly method: string;
    /** The endpoint's path in the schema. */
    readonly endpoint: string;
    /** The path of the request. */
    readonly path: string;
    /** What deletes an item. */
    readonly removal: IRemoval;
}

/** The routes of each definition that has been asked about. */
const ROUTES = new WeakMap<TTrackedApi, readonly IRoute[]>();

/**
 * Finds every request to an API that is tracked, once for each definition. `POST` is on an endpoint
 * and the other methods on an item.
 *
 * @param definition - The API.
 * @returns The routes, in the order of the endpoints.
 */
function routesOf(definition: TTrackedApi): readonly IRoute[] {
    const known = ROUTES.get(definition);
    if (known !== undefined) {
        return known;
    }
    const routes = Object.keys(definition.endpoints ?? {}).flatMap((endpoint) => {
        const removal = removalOf(definition, endpoint);
        return TRACKED_METHODS.flatMap((method) => {
            const form = method === 'POST' ? 'collection' : 'item';
            const operation = operationAt(definition, endpoint, method.toLowerCase(), form);
            return removal === undefined || operation === undefined
                ? []
                : [{ method, endpoint, path: operation.path, removal }];
        });
    });
    ROUTES.set(definition, routes);
    return routes;
}

/**
 * Finds what a request may create, or deletes, among the endpoints whose items can be deleted.
 *
 * @param definition - The API, with the base URL that is in use.
 * @param method - The request's method, in upper case.
 * @param url - The request's URL.
 * @returns What the request concerns, or `undefined` when it creates and deletes nothing that is
 *   tracked.
 *
 * @internal
 */
export function matchCall(
    definition: TTrackedApi,
    method: string,
    url: URL,
): IMatchedCall | undefined {
    const { slug: api, baseUrl } = definition;
    if (!URL.canParse(baseUrl)) {
        return undefined;
    }
    const base = new URL(baseUrl);
    if (url.origin !== base.origin) {
        return undefined;
    }
    for (const route of routesOf(definition)) {
        const known =
            route.method === method
                ? readTemplate(url.pathname, base.pathname, route.path)
                : undefined;
        if (known !== undefined) {
            const { endpoint, removal } = route;
            const missing = method === 'POST' ? lastParameter(removal.path) : undefined;
            return { place: { api, baseUrl, endpoint }, removal, known, missing };
        }
    }
    return undefined;
}

/**
 * Finds the identifiers of everything that a request created.
 *
 * @remarks
 * A `Location` header that has the path of an item is the most certain source, so it comes first,
 * also on a redirect. Otherwise the identifier is a property of the body: one with the parameter's
 * name, or `id` when the parameter identifies what the path is about. Nothing else is taken, because
 * a wrong identifier would delete something that the test did not create. For the same reason, a
 * list counts only with `201`: a search is often a `POST` that answers `200` with records that exist
 * already.
 *
 * @param call - The request.
 * @param answer - What the server answered.
 * @returns The identifiers of each item, an empty list when nothing was created, or `undefined` when
 *   something was created whose identifier the answer does not tell.
 *
 * @internal
 */
export function createdBy(
    call: IMatchedCall,
    answer: IAnswer,
): readonly TIdentifiers[] | undefined {
    const { known, missing } = call;
    const { status } = answer;
    if (missing === undefined) {
        // A PUT to an item's path creates the item only when it says so.
        return status === 201 ? [known] : [];
    }
    const located = status < 400 ? locatedBy(call, answer.location) : undefined;
    if (located !== undefined) {
        return [{ ...located, ...known }];
    }
    return status >= 200 && status < 300 ? describedBy(call, answer, missing) : [];
}

/**
 * Reads the identifiers from the body of a successful answer.
 *
 * @param call - The request.
 * @param answer - What the server answered.
 * @param missing - The parameter that only the body can tell.
 * @returns The same as {@link createdBy}.
 */
function describedBy(
    call: IMatchedCall,
    answer: IAnswer,
    missing: string,
): readonly TIdentifiers[] | undefined {
    const { known, removal } = call;
    const { status } = answer;
    const values = identifiersIn({ status, body: parsed(answer.body) }, removal.path, known);
    return values?.map((value) => ({ ...known, [missing]: String(value) }));
}

/**
 * Reads the identifiers from a `Location` header.
 *
 * @param call - The request.
 * @param location - The header, which may be relative.
 * @returns The identifiers, or `undefined` when the header is absent or not the path of an item.
 */
function locatedBy(
    call: IMatchedCall,
    location: string | null | undefined,
): TIdentifiers | undefined {
    const { place, removal } = call;
    if (typeof location !== 'string' || !URL.canParse(location, place.baseUrl)) {
        return undefined;
    }
    const base = new URL(place.baseUrl);
    const url = new URL(location, base);
    return url.origin === base.origin
        ? readTemplate(url.pathname, base.pathname, removal.path)
        : undefined;
}

/** An answer whose body is parsed. */
interface IParsedAnswer {
    /** The HTTP status. */
    readonly status: number;
    /** The parsed body. */
    readonly body: unknown;
}

/**
 * Finds the identifiers of what an answer to a `POST` says was created.
 *
 * @remarks
 * A list below a parent, such as the lines of a cart, can hold all that the parent has, old and new.
 * The `id` in a `202` is often that of a job. Neither says which item is new.
 *
 * @param answer - The answer.
 * @param itemPath - The path of an item of the endpoint.
 * @param known - The identifiers of the parents, which the path of the request has.
 * @returns The values as the API gave them, an empty list when nothing was created, or `undefined`
 *   when the answer does not clearly say.
 */
function identifiersIn(
    answer: IParsedAnswer,
    itemPath: string,
    known: TIdentifiers,
): readonly (string | number)[] | undefined {
    const { status, body } = answer;
    const { items, isList } = contentOf(body);
    if (isList && status !== 201) {
        return [];
    }
    const parents = Object.values(known);
    if (items.length === 0 || (isList && parents.length > 0)) {
        return undefined;
    }
    const isAccepted = status === 202;
    const values = items.map((item) => identifierIn(item, itemPath, { parents, isAccepted }));
    return values.every((value) => value !== undefined) ? values : undefined;
}

/**
 * Finds the identifier of the one item that an answer to a `POST` says was created.
 *
 * @param answer - The answer.
 * @param itemPath - The path of an item of the endpoint.
 * @param known - The identifiers of the parents, which the path of the request has.
 * @returns The value as the API gave it, or `undefined` when the answer does not clearly say.
 *
 * @internal
 */
export function createdIdentifier(
    answer: IParsedAnswer,
    itemPath: string,
    known: TIdentifiers,
): string | number | undefined {
    const values = identifiersIn(answer, itemPath, known);
    return values?.length === 1 ? values[0] : undefined;
}

/**
 * Finds the identifier of an item in a list.
 *
 * @param item - The item.
 * @param itemPath - The path of an item of the endpoint.
 * @returns The value as the API gave it, or `undefined` when the item does not clearly hold it.
 *
 * @internal
 */
export function identifierOf(item: unknown, itemPath: string): string | number | undefined {
    return isRecord(item) ? identifierIn(item, itemPath) : undefined;
}

/**
 * Parses a response body.
 *
 * @param text - The body's text.
 * @returns The value, or `undefined` when it is not JSON.
 */
function parsed(text: string | undefined): unknown {
    try {
        const value: unknown = JSON.parse(text ?? '');
        return value;
    } catch {
        return undefined;
    }
}

/** What a response body holds. */
interface IContent {
    /** The items, or none when the body holds no objects. */
    readonly items: readonly Readonly<Record<string, unknown>>[];
    /** Whether they came as a list. */
    readonly isList: boolean;
}

/**
 * Reads the items from a response body: the body itself, or what a common wrapper holds.
 *
 * @param value - The parsed body.
 * @returns The items, and whether they came as a list.
 */
function contentOf(value: unknown): IContent {
    const wrapper = isRecord(value)
        ? wrapperIn(Object.keys(value), (name) => isObject(value, name))
        : undefined;
    const content = isRecord(value) && wrapper !== undefined ? value[wrapper] : value;
    const isList = Array.isArray(content);
    const items: readonly unknown[] = isList ? content : [content];
    return { items: items.every(isRecord) ? items : [], isList };
}

/**
 * Whether a property of a body holds an object or a list.
 *
 * @param value - The body.
 * @param name - The property.
 * @returns `true` when it does.
 */
function isObject(value: Readonly<Record<string, unknown>>, name: string): boolean {
    return typeof value[name] === 'object' && value[name] !== null;
}

/** What else is known about an item whose identifier is looked for. */
interface IItemOrigin {
    /**
     * The identifiers in the path of the request. An `id` that equals one of them may be that of the
     * parent, so it is not taken.
     */
    readonly parents?: readonly string[];
    /** Whether the answer was `202`. Its `id` may be that of a job, so it is not taken. */
    readonly isAccepted?: boolean;
}

/**
 * Finds the identifier of one item.
 *
 * @param item - The item.
 * @param itemPath - The path of an item, such as `/users/{userId}`.
 * @param origin - Where the item was found.
 * @returns The value, or `undefined` when no property clearly holds it, or when the one that does
 *   holds a rounded number. Another property is not tried then: it can be the `id` of something else.
 */
function identifierIn(
    item: Readonly<Record<string, unknown>>,
    itemPath: string,
    origin: IItemOrigin = {},
): string | number | undefined {
    const { parents = [], isAccepted = false } = origin;
    const names = Object.keys(item);
    const identifier = ownIdentifierKeys(names, itemPath, (name) => isObject(item, name))
        .filter(
            (key) => !/^_?id$/iu.test(key) || !(isAccepted || parents.includes(String(item[key]))),
        )
        .map((key) => item[key])
        .find(
            (value): value is string | number =>
                (typeof value === 'string' && value !== '') || typeof value === 'number',
        );
    return typeof identifier === 'number' && !isExact(identifier) ? undefined : identifier;
}

/**
 * Whether a number is still the one that was written. JavaScript rounds larger ones, and a rounded
 * identifier can be that of another item.
 *
 * @param value - The number.
 * @returns `false` beyond `Number.MAX_SAFE_INTEGER`.
 *
 * @internal
 */
export function isExact(value: number): boolean {
    return Math.abs(value) <= Number.MAX_SAFE_INTEGER;
}
