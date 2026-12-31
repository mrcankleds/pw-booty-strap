// The typed client, call signatures, mocks and the page `api` member.

import type {
    TApiReference,
    TDefinitionOf,
    TEndpointsOf,
    TFilterModeOf,
    TOperationIdOf,
    TOperationResponse,
    TOperationsOf,
} from './definition-types.ts';
import type {
    IEndpointResult,
    IEndpointSettings,
    TEndpointAt,
    TEndpointClient,
    TEndpointMap,
    TEndpointPath,
    TFilterMode,
    TNoEndpoints,
} from './endpoint/index.ts';
import type {
    ICallControls,
    IOperationRequest,
    IOperationTypes,
    TDeepPartial,
    TOperationTypes,
} from './operation-types.ts';
import type { IGraphqlClient, IGraphqlMeta } from './graphql/index.ts';
import type { TOnlyStreams, TStreamMember } from './stream-types.ts';

/**
 * The options a caller passes to one typed operation: its inputs without the fixed `url`, and an
 * abort signal.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TCallOptions<TRequest extends IOperationRequest> = Omit<TRequest, 'url'> &
    ICallControls;

/**
 * The arguments of one typed operation: the options are optional only when every input is.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TCallArgs<TRequest extends IOperationRequest> =
    // `Partial<T>` is assignable to `T` only when every property of `T` is already optional.
    Partial<TCallOptions<TRequest>> extends TCallOptions<TRequest>
        ? [options?: TCallOptions<TRequest>]
        : [options: TCallOptions<TRequest>];

/**
 * The result of a successful typed call. Failed calls reject instead.
 *
 * @typeParam TData - The validated response body.
 *
 * @public
 */
export interface IApiResult<TData> extends IEndpointResult<TData> {
    /** The response body, already validated against the operation's schema. */
    readonly data: TData;
    /** The request that was sent. */
    readonly request: Request;
}

/**
 * One typed operation: its call arguments and its validated result. One that can answer with a stream
 * has a `stream` member, and nothing else when that is its only answer.
 *
 * @typeParam TOperation - The operation's types.
 *
 * @public
 */
export type TApiCall<TOperation extends IOperationTypes> = (TOnlyStreams<TOperation> extends true
    ? unknown
    : (...args: TCallArgs<TOperation['request']>) => Promise<IApiResult<TOperation['response']>>) &
    TStreamMember<TOperation, TCallArgs<TOperation['request']>>;

/**
 * The member of a typed client that opens an endpoint.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoints - The API's endpoints, by path.
 * @typeParam TFilter - The API's filter mode.
 *
 * @public
 */
export interface IEndpointAccess<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>,
    TFilter extends TFilterMode,
> {
    /**
     * Opens an endpoint, whose methods are named after the HTTP methods in the schema.
     *
     * @remarks
     * The client of an endpoint is built once and reused, so there is no need to keep it.
     *
     * The path of an item, such as `"/users/{id}"`, opens the same endpoint with only the methods
     * that work on one item. They still take the identifier first: `endpoint('/users/{id}').get(1)`
     * is `endpoint('/users').get(1)`.
     *
     * @typeParam TPath - The endpoint's path.
     * @typeParam TMode - The filter mode, when `settings` changes it.
     * @param path - The path in the schema, such as `"/users"` or `"/users/{id}"`.
     * @param settings - The filter mode, to use another one than the API's.
     * @returns The endpoint's client.
     * @throws An `Error` listing the API's endpoints when it has no such endpoint.
     */
    readonly endpoint: <
        // As a template, so that an error lists the paths rather than the name of their type.
        TPath extends `${TEndpointPath<TOperations, TEndpoints>}`,
        TMode extends TFilterMode = TFilter,
    >(
        path: TPath,
        settings?: IEndpointSettings<TMode>,
    ) => TEndpointClient<TOperations, TEndpointAt<TOperations, TEndpoints, TPath>, TMode>;
}

/**
 * The typed client for one API: one method per operation, named after the SDK function, and
 * `endpoint`, which calls the same operations by path and HTTP method.
 *
 * @example
 * ```ts
 * const ada = await api.users.endpoint('/users').post({ name: 'Ada' });
 * const { response } = await api.users.getUserById({ path: { id: ada.id } });
 * ```
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoints - The API's endpoints, by path.
 * @typeParam TFilter - The API's filter mode.
 *
 * @public
 */
export type TApiClient<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations> = TNoEndpoints,
    TFilter extends TFilterMode = 'auto',
> = {
    readonly [TId in keyof TOperations]: TApiCall<TOperations[TId]>;
} & IEndpointAccess<TOperations, TEndpoints, TFilter>;

/**
 * The typed client for the API that a {@link TApiReference} names.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TApiClientOf<TApi extends TApiReference> =
    TDefinitionOf<TApi> extends {
        /** The schema of a GraphQL API. */
        readonly graphql: IGraphqlMeta<infer TSchema>;
    }
        ? IGraphqlClient<TSchema>
        : TOperationsOf<TApi> extends infer TOperations
          ? TOperations extends TOperationTypes<keyof TOperations>
              ? TEndpointsOf<TApi> extends infer TEndpoints
                  ? TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>
                      ? TApiClient<TOperations, TEndpoints, TFilterModeOf<TApi>>
                      : TApiClient<TOperations>
                  : never
              : never
          : never;

/**
 * The client for one endpoint of the API that a {@link TApiReference} names, or `never` when the
 * API has no such endpoint.
 *
 * @typeParam TApi - A slug or a definition.
 * @typeParam TPath - The endpoint's path.
 * @typeParam TMode - The filter mode.
 *
 * @public
 */
export type TEndpointClientOf<
    TApi extends TApiReference,
    TPath,
    TMode extends TFilterMode = TFilterModeOf<TApi>,
> =
    TOperationsOf<TApi> extends infer TOperations
        ? TOperations extends TOperationTypes<keyof TOperations>
            ? TEndpointsOf<TApi> extends infer TEndpoints
                ? TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>
                    ? TPath extends TEndpointPath<TOperations, TEndpoints>
                        ? TEndpointClient<
                              TOperations,
                              TEndpointAt<TOperations, TEndpoints, TPath>,
                              TMode
                          >
                        : never
                    : never
                : never
            : never
        : never;

/**
 * Options for a mocked operation.
 *
 * @public
 */
export interface IMockOperationOptions {
    /**
     * The HTTP status to answer with.
     *
     * @defaultValue `200`.
     */
    readonly status?: number;
}

/**
 * Serves a fixed, schema-checked response for every request to one operation.
 *
 * @remarks
 * The route pattern and method come from the operation's metadata, and `body` is validated
 * against its response schema before anything is served, so a mock that drifts from the API
 * fails at once. Give only the fields that matter: the others that it requires are made from the schema.
 * It returns the whole body.
 *
 * @example
 * ```ts
 * const user = await this.util.network.mock.operation('users', 'getUserById', { name: 'Ada' });
 * ```
 *
 * @typeParam TApi - A slug or a definition.
 * @typeParam TId - The operation id.
 *
 * @public
 */
export type TMockOperation = <TApi extends TApiReference, TId extends TOperationIdOf<TApi>>(
    api: TApi,
    operationId: TId,
    body?: TDeepPartial<TOperationResponse<TApi, TId>>,
    options?: IMockOperationOptions,
) => Promise<TOperationResponse<TApi, TId>>;

/**
 * The `api` member of a page that names an API.
 *
 * @typeParam TApi - The API reference from the page's `api` option.
 *
 * @public
 */
export interface ITypedApiUtility<TApi extends TApiReference> {
    /** The typed client for the API named by the page's `api` option. */
    readonly api: TApiClientOf<TApi>;
}

/**
 * The `api` member of a page that names an endpoint of an API.
 *
 * @typeParam TApi - The API reference from the page's `api` option.
 * @typeParam TPath - The path from the page's `endpoint` option.
 * @typeParam TMode - The filter mode.
 *
 * @public
 */
export interface IEndpointApiUtility<
    TApi extends TApiReference,
    TPath,
    TMode extends TFilterMode = TFilterModeOf<TApi>,
> {
    /** The client for the endpoint named by the page's `endpoint` option. */
    readonly api: TEndpointClientOf<TApi, TPath, TMode>;
}

/**
 * The filter mode of a page: its own `filter`, or the API's when it sets none. A `filter` that
 * might be absent gives both, so `filterBy` is not offered until the options are narrowed.
 *
 * @typeParam TOptions - The page's options type.
 * @typeParam TApi - The API reference from the page's `api` option.
 *
 * @public
 */
export type TPageFilterMode<TOptions, TApi extends TApiReference> = TOptions extends {
    /** The filter mode that the page sets. */
    readonly filter: infer TMode extends TFilterMode;
}
    ? TMode
    : TOptions extends {
            /** The filter mode that the page might set. */
            readonly filter?: infer TMaybe;
        }
      ? unknown extends TMaybe
          ? TFilterModeOf<TApi>
          : Extract<TMaybe, TFilterMode> | TFilterModeOf<TApi>
      : TFilterModeOf<TApi>;

/**
 * The `api` member of a page that names an API and may name one of its endpoints. An
 * `endpoint` that might be absent gives either client, which the caller must narrow.
 *
 * @typeParam TOptions - The page's options type.
 * @typeParam TApi - The API reference from the page's `api` option.
 *
 * @public
 */
export type TNamedApiUtility<TOptions, TApi extends TApiReference> = TOptions extends {
    /** The endpoint that the page names. */
    readonly endpoint: infer TPath extends string;
}
    ? IEndpointApiUtility<TApi, TPath, TPageFilterMode<TOptions, TApi>>
    : 'endpoint' extends keyof TOptions
      ? IUntypedApiUtility<
            | TApiClientOf<TApi>
            | TEndpointClientOf<
                  TApi,
                  Exclude<TOptions['endpoint'], undefined>,
                  TPageFilterMode<TOptions, TApi>
              >
        >
      : ITypedApiUtility<TApi>;

/**
 * The `api` member of a page that sets only `apiUrl`.
 *
 * @typeParam TUntyped - The untyped client type.
 *
 * @public
 */
export interface IUntypedApiUtility<TUntyped> {
    /** The untyped client for the page's `apiUrl` option. */
    readonly api: TUntyped;
}

/**
 * The `api` member of a page, chosen by the page's options.
 *
 * @remarks
 * - `{ api: slug | definition }` gives the typed client for that API
 * - `{ api, endpoint }` gives the client for that endpoint
 * - `{ apiUrl }` alone gives `TUntyped`, the untyped `ApiClient`
 * - Neither gives `unknown`, which adds nothing to an intersection, so there is no `api`
 *
 * @typeParam TOptions - The page's options type.
 * @typeParam TUntyped - The untyped client type, passed in to keep this module free of Playwright.
 *
 * @public
 */
export type TApiUtilitiesFor<TOptions, TUntyped> = TOptions extends {
    /** The API that the page names. */
    readonly api: infer TApi extends TApiReference;
}
    ? TNamedApiUtility<TOptions, TApi>
    : TOptions extends {
            /** The base URL that the page names. */
            readonly apiUrl: string;
        }
      ? TMaybeTypedApiUtility<TOptions, TUntyped>
      : unknown;

/**
 * The `api` member for options that require `apiUrl` and might also name an `api`.
 *
 * @remarks
 * A configured `api` takes precedence at runtime, so when the options declare an optional (or
 * possibly `undefined`) `api`, the member is the untyped client or the typed client: a union the
 * caller must narrow before using a method that only one of them has. Options that do not
 * declare `api` at all give just the untyped client.
 *
 * @typeParam TOptions - Options that include a required `apiUrl`.
 * @typeParam TUntyped - The untyped client type.
 *
 * @public
 */
export type TMaybeTypedApiUtility<TOptions, TUntyped> = 'api' extends keyof TOptions
    ? TOptions extends {
          /** The API that the options might name. */
          readonly api?: infer TMaybe;
      }
        ? IUntypedApiUtility<TUntyped | TApiClientOf<Extract<TMaybe, TApiReference>>>
        : IUntypedApiUtility<TUntyped>
    : IUntypedApiUtility<TUntyped>;
