// The API definition, the slug registry and the type-level lookups that resolve a reference.

import type { TApiAuth, TSecurityScheme } from './credential-types.ts';
import type { TNoEndpoints, TEndpointMap, TEndpointPath, TFilterMode } from './endpoint/index.ts';
import type { TApiSdk, TOperationsMeta, TOperationTypes, TSchemeOf } from './operation-types.ts';

/**
 * Everything the runtime needs to call, mock and authenticate one API. The generated wrapper
 * exports one per slug, such as `USERS_API`.
 *
 * @remarks
 * The SDK, the operation metadata and the `auth` block are all derived from `TOperations`, so the
 * generated operation types are the single source of truth.
 *
 * `endpoints` groups those operations by path, so the typed client offers
 * `client.endpoint('/users').post(...)` beside `client.createUser(...)`. The generated wrapper
 * always sets it; a definition without it has no endpoints to name.
 *
 * @typeParam TSlug - The API's slug, such as `"users"`.
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoints - The API's endpoints, by path.
 * @typeParam TFilter - How `filterBy` finds its matches unless a page or a call says otherwise.
 *
 * @public
 */
export interface IApiDefinition<
    TSlug extends string = string,
    TOperations extends TOperationTypes<keyof TOperations> = TOperationTypes,
    TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations> = TNoEndpoints,
    TFilter extends TFilterMode = TFilterMode,
> {
    /** The API's endpoints, by path, with the operation behind each HTTP method. */
    readonly endpoints?: TEndpoints;
    /**
     * How `filterBy` finds its matches unless a page or a call says otherwise.
     *
     * @defaultValue `'auto'`.
     */
    readonly filter?: TFilter;
    /**
     * Whether an `ApiError`'s message shows the response body.
     *
     * @defaultValue `false`.
     */
    readonly includeErrorBody?: boolean;
    /** `false` when what tests create in this API is left alone. Clean-up must also be on. */
    readonly cleanUp?: false;
    /** The slug from `playwright.config.ts`. */
    readonly slug: TSlug;
    /** The base URL that operation paths are resolved against. */
    readonly baseUrl: string;
    /** The generated hey-api SDK functions. */
    readonly sdk: TApiSdk<TOperations>;
    /** Method, path pattern, security and response schema for each operation. */
    readonly operations: TOperationsMeta<TOperations>;
    /** Credentials for every security scheme that an operation needs. */
    readonly auth: TApiAuth<TSchemeOf<TOperations>>;
    /** How each scheme in `auth` sends its credential. Absent for an API without security. */
    readonly securitySchemes?: Readonly<Record<string, TSecurityScheme>>;
}

/**
 * Generated APIs by slug. Empty here; the generated registry (`index.ts` in the output folder)
 * adds to it.
 *
 * @example
 * ```ts
 * declare module 'pw-booty-strap/api' {
 *     interface IApiRegistry {
 *         users: typeof USERS_API;
 *     }
 * }
 * ```
 *
 * @public
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- empty on purpose: filled by module augmentation
export interface IApiRegistry {}

/**
 * A registered API slug, such as `"users"`. `never` until a generated registry is imported.
 *
 * @public
 */
export type TApiSlug = Extract<keyof IApiRegistry, string>;

/**
 * Names an API: either a registered slug or the definition itself.
 *
 * @public
 */
export type TApiReference = TApiSlug | IApiDefinition;

/**
 * The definition that a {@link TApiReference} names.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TDefinitionOf<TApi extends TApiReference> = TApi extends TApiSlug
    ? Extract<IApiRegistry[TApi], IApiDefinition>
    : Extract<TApi, IApiDefinition>;

/**
 * The operation types of the API that a {@link TApiReference} names.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TOperationsOf<TApi extends TApiReference> =
    TDefinitionOf<TApi> extends IApiDefinition<string, infer TOperations> ? TOperations : never;

/**
 * The endpoints of the API that a {@link TApiReference} names, or {@link TNoEndpoints} when its
 * definition declares none.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TEndpointsOf<TApi extends TApiReference> =
    TDefinitionOf<TApi> extends {
        /** The endpoints that the definition declares. */
        readonly endpoints?: infer TEndpoints;
    }
        ? Exclude<TEndpoints, undefined> extends infer TDeclared
            ? TDeclared extends TEndpointMap<keyof TDeclared, keyof TOperationsOf<TApi>>
                ? TDeclared
                : TNoEndpoints
            : never
        : TNoEndpoints;

/**
 * The paths that `endpoint` accepts for the API that a {@link TApiReference} names: its endpoints,
 * such as `"/users"`, and the paths of their items, such as `"/users/{id}"`.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TEndpointOf<TApi extends TApiReference> =
    TOperationsOf<TApi> extends infer TOperations
        ? TOperations extends TOperationTypes<keyof TOperations>
            ? TEndpointsOf<TApi> extends infer TEndpoints
                ? TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>
                    ? // As a template, so that an error lists the paths rather than this type.
                      `${TEndpointPath<TOperations, TEndpoints>}`
                    : never
                : never
            : never
        : never;

/**
 * The filter mode that the definition of an API sets, or `"auto"` when it sets none.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TFilterModeOf<TApi extends TApiReference> =
    TDefinitionOf<TApi> extends {
        /** The filter mode that the definition sets. */
        readonly filter?: infer TFilter;
    }
        ? TFilterMode extends TFilter
            ? 'auto'
            : Extract<TFilter, TFilterMode>
        : 'auto';

/**
 * The operation ids (SDK function names) of the API that a {@link TApiReference} names.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TOperationIdOf<TApi extends TApiReference> = Extract<keyof TOperationsOf<TApi>, string>;

/**
 * The successful response body of one operation.
 *
 * @typeParam TApi - A slug or a definition.
 * @typeParam TId - The operation id.
 *
 * @public
 */
export type TOperationResponse<
    TApi extends TApiReference,
    TId extends TOperationIdOf<TApi>,
> = TOperationsOf<TApi>[TId] extends {
    /** The successful response body of the operation. */
    readonly response: infer TResponse;
}
    ? TResponse
    : never;
