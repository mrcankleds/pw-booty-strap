// The endpoint model: which operations each endpoint has, and the client that calls them by HTTP
// method, such as `api.get(id)`.

import type { THttpMethod, TOperationTypes } from '../operation-types.ts';
import type { TFilterMember, TItemOf } from './filter-types.ts';
import type { TFormCall } from './call-types.ts';
import type { TFormId } from './path-types.ts';

/**
 * The HTTP methods an endpoint client can have, in the lower case that its members are named in.
 *
 * @public
 */
export type TEndpointMethod = Lowercase<THttpMethod>;

/**
 * How `filterBy` finds its matches.
 *
 * @remarks
 * - `'auto'` sends every criterion that the API has a matching query parameter for, then checks all
 *   of them on the items that come back.
 * - `'query'` sends every criterion and trusts the API's answer. The criteria are the endpoint's
 *   query parameters rather than the fields of an item. Use it when a parameter means something
 *   other than "equals", such as a search term.
 * - `'local'` sends no criterion and checks all of them on the items that come back. Use it when a
 *   parameter shares its name with a field but means something else.
 *
 * @public
 */
export const FILTER_MODES = ['auto', 'query', 'local'] as const;

/**
 * How `filterBy` finds its matches: `"auto" | "query" | "local"`. See {@link FILTER_MODES}.
 *
 * @public
 */
export type TFilterMode = (typeof FILTER_MODES)[number];

/**
 * The operations behind one HTTP method of an endpoint.
 *
 * @typeParam TId - The API's operation ids.
 *
 * @public
 */
export interface IEndpointForms<TId extends PropertyKey = string> {
    /** The operation on the endpoint's own path, such as `GET /users`. */
    readonly collection?: TId;
    /** The operation on one item of the endpoint, such as `GET /users/{id}`. */
    readonly item?: TId;
}

/**
 * Where an endpoint's `GET` response holds its items, and which of their fields the API can filter
 * on.
 *
 * @public
 */
export interface IEndpointList {
    /** The property that holds the items. Absent when the response is the list itself. */
    readonly key?: string;
    /** The query parameters that match a field of an item by name and type. */
    readonly query: readonly string[];
}

/**
 * One endpoint of an API: a path, and the item path below it when there is one.
 *
 * @typeParam TId - The API's operation ids.
 *
 * @public
 */
export interface IEndpoint<TId extends PropertyKey = string> {
    /** The operations behind each HTTP method that the schema declares. */
    readonly methods: Readonly<Partial<Record<TEndpointMethod, IEndpointForms<TId>>>>;
    /** Describes the items that `GET` lists. Absent when the endpoint does not list objects. */
    readonly list?: IEndpointList;
}

/**
 * Every endpoint of an API, keyed by its path in the schema, such as `/users`.
 *
 * @remarks
 * Generic constraints use `TEndpointMap<keyof TEndpoints, TId>`, so that the paths stay literal.
 *
 * @typeParam TPath - The endpoint paths.
 * @typeParam TId - The API's operation ids.
 *
 * @public
 */
export type TEndpointMap<
    TPath extends PropertyKey = string,
    TId extends PropertyKey = string,
> = Readonly<Record<TPath, IEndpoint<TId>>>;

/**
 * The endpoints of an API that declares none.
 *
 * @public
 */
// eslint-disable-next-line @typescript-eslint/no-generated-empty-object-type -- empty on purpose: an API with no endpoints has no paths to name
export type TNoEndpoints = Readonly<Record<never, never>>;

/**
 * The client of one endpoint: a method for each HTTP method that the schema declares, and
 * `filterBy` when it lists objects.
 *
 * @remarks
 * Every method resolves with the validated response body, or with the response's `Headers` for
 * `head` and `options`, and rejects as the operation behind it does. To see the status and headers
 * too, use `withResponse`, such as `users.post.withResponse(...)`. To test how the API fails, use
 * `raw`, which checks nothing and accepts every status. See {@link IEndpointCall}.
 *
 * A method that works on both the endpoint and one of its items has both forms: `get()` lists, and
 * `get(id)` reads one.
 *
 * @example
 * ```ts
 * const users = api.shop.endpoint('/users');
 * const ada = await users.post({ name: 'Ada' });
 * await users.get(ada.id);
 * await users.filterBy({ name: 'Ada' });
 * await users.delete(ada.id);
 * ```
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoint - The endpoint.
 * @typeParam TMode - How `filterBy` finds its matches.
 *
 * @public
 */
export type TEndpointClient<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoint extends IEndpoint<keyof TOperations>,
    TMode extends TFilterMode,
> = {
    // The order matters: the compiler explains a wrong call by the last form, and only the
    // collection's can name a misspelt query parameter.
    readonly [TMethod in keyof TEndpoint['methods']]: TFormCall<
        TOperations,
        TFormId<TEndpoint['methods'][TMethod], 'item'>,
        TMethod
    > &
        TFormCall<TOperations, TFormId<TEndpoint['methods'][TMethod], 'collection'>, TMethod>;
} & (TEndpoint extends {
    /** The endpoint lists objects. */
    readonly list: infer TList;
    /** Its `GET` operation. */
    readonly methods: {
        /** The list operation. */
        readonly get: {
            /** The operation id. */
            readonly collection: infer TId extends keyof TOperations;
        };
    };
}
    ? TFilterMember<
          TOperations[TId]['request'],
          TItemOf<TOperations[TId]['response'], TList>,
          TMode
      >
    : unknown);

/**
 * Settings for the client of one endpoint.
 *
 * @typeParam TMode - The filter mode.
 *
 * @public
 */
export interface IEndpointSettings<TMode extends TFilterMode = TFilterMode> {
    /**
     * How `filterBy` finds its matches.
     *
     * @defaultValue The API's `filter` from `playwright.config.ts`.
     */
    readonly filter?: TMode;
}
