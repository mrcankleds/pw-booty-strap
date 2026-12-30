// Operation, CRUD and HTTP-method types of `pw-booty-strap/api`: the compile-time and
// runtime descriptions that the generated wrapper emits.

import type { IStreamMeta, IStreamTypes } from './stream-types.ts';

/**
 * The CRUD operations that a resource's request and response aliases are keyed by.
 *
 * @remarks
 * `partial` is never inferred from a route; it is the deep-partial form of another operation.
 *
 * @public
 */
export const CRUD_OPERATIONS = [
    'create',
    'read',
    'list',
    'update',
    'replace',
    'delete',
    'partial',
] as const;

/**
 * The HTTP methods an operation can use, in the upper case that OpenAPI routes are written in.
 *
 * @public
 */
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;

/**
 * A CRUD operation: `"create" | "read" | "list" | "update" | "replace" | "delete" | "partial"`.
 *
 * @public
 */
export type TCrudOperation = (typeof CRUD_OPERATIONS)[number];

/**
 * An HTTP method, such as `"GET"`.
 *
 * @public
 */
export type THttpMethod = (typeof HTTP_METHODS)[number];

/**
 * `T` with every property optional, all the way down, including inside arrays.
 *
 * @remarks
 * Optional properties may be left out but not set to `undefined`, which matches how a partial
 * JSON body is merged over defaults.
 *
 * @typeParam T - The type to make partial.
 *
 * @public
 */
export type TDeepPartial<T> = T extends (infer TItem)[]
    ? TDeepPartial<TItem>[]
    : T extends readonly (infer TItem)[]
      ? readonly TDeepPartial<TItem>[]
      : T extends object
        ? { [TKey in keyof T]?: TDeepPartial<T[TKey]> }
        : T;

/**
 * The shape of a hey-api `T{Name}Request` type: the inputs of one operation.
 *
 * @public
 */
export interface IOperationRequest {
    /** The request body, present only when the operation has one. */
    readonly body?: unknown;
    /** Header parameters. */
    readonly headers?: unknown;
    /** Path parameters, such as `{ id: 1 }`. */
    readonly path?: unknown;
    /** Query parameters. */
    readonly query?: unknown;
    /** The path pattern. Fixed by the operation, so callers never pass it. */
    readonly url: string;
}

/**
 * What every call accepts besides the inputs that the schema declares.
 *
 * @public
 */
export interface ICallControls {
    /** Cancels the call, which then rejects with the signal's reason. */
    readonly signal?: AbortSignal;
}

/**
 * The compile-time description of one operation, emitted into the generated wrapper.
 *
 * @public
 */
export interface IOperationTypes {
    /** The operation's inputs: its hey-api `T{Name}Request` type. */
    readonly request: IOperationRequest;
    /** The successful response body: its hey-api `T{Name}Response` type. */
    readonly response: unknown;
    /** The security scheme names the operation needs, or `never` when it needs none. */
    readonly security: string;
    /** Its stream, present only when the operation can answer with one. */
    readonly stream?: IStreamTypes;
}

/**
 * The compile-time description of every operation of an API, keyed by SDK function name.
 *
 * @remarks
 * Generic constraints use `TOperationTypes<keyof TOperations>`, so the generated wrapper can
 * declare its operations as an interface, which has no index signature.
 *
 * @typeParam TId - The operation ids.
 *
 * @public
 */
export type TOperationTypes<TId extends PropertyKey = string> = Readonly<
    Record<TId, IOperationTypes>
>;

/**
 * Every security scheme name that some operation in `TOperations` needs.
 *
 * @typeParam TOperations - The API's operation types.
 *
 * @public
 */
export type TSchemeOf<TOperations extends TOperationTypes<keyof TOperations>> =
    TOperations[keyof TOperations]['security'];

/**
 * A runtime schema that validates a response body. Zod schemas satisfy it as they are.
 *
 * @public
 */
export interface IResponseSchema {
    /**
     * Validates a value, rejecting when it does not match.
     *
     * @param data - The value to check.
     * @returns The parsed value.
     */
    parseAsync: (data: unknown) => Promise<unknown>;
}

/**
 * The runtime description of one operation, emitted into the generated wrapper.
 *
 * @typeParam TScheme - The security scheme names this operation may list.
 *
 * @public
 */
export interface IOperationMeta<TScheme extends string = string> {
    /** The HTTP method. */
    readonly method: THttpMethod;
    /** The path pattern relative to the base URL, such as `"/users/{id}"`. */
    readonly path: string;
    /**
     * The security requirement groups: every scheme of a group is needed (AND), and the first
     * satisfiable group is used (OR). An empty group means that anonymous access is allowed.
     */
    readonly security: readonly (readonly TScheme[])[];
    /** `true` when the operation takes a request body. */
    readonly hasBody?: boolean;
    /** Validates the successful response body; used by mocks before they are served. */
    readonly response: IResponseSchema;
    /** Its stream, when the operation can answer with one. */
    readonly stream?: IStreamMeta;
}

/**
 * The runtime metadata for every operation of an API.
 *
 * @typeParam TOperations - The API's operation types.
 *
 * @public
 */
export type TOperationsMeta<TOperations extends TOperationTypes<keyof TOperations>> = {
    readonly [TId in keyof TOperations]: IOperationMeta<TOperations[TId]['security']>;
};

/**
 * A generated hey-api SDK function, described only as far as the registry needs.
 *
 * @remarks
 * The runtime binds each function to a Playwright-backed client; callers see
 * {@link TApiClient} instead, so the loose parameter type never reaches tests.
 *
 * @public
 */
export type TSdkFunction = (options: never) => Promise<unknown>;

/**
 * The generated SDK module of an API: one function per operation.
 *
 * @typeParam TOperations - The API's operation types.
 *
 * @public
 */
export type TApiSdk<TOperations extends TOperationTypes<keyof TOperations>> = {
    readonly [TId in keyof TOperations]: TSdkFunction;
};

/**
 * A CRUD operation that a route can perform: every one except `partial`,
 * which is only ever a type.
 *
 * @public
 */
export type TResourceOperation = Exclude<TCrudOperation, 'partial'>;

/**
 * The resource-level request or response types of one API, keyed by CRUD operation, with
 * `partial` derived from another entry.
 *
 * @remarks
 * Used by the generated wrapper to build `T{Resource}Request` and `T{Resource}Response`.
 *
 * @typeParam TShapes - One type per CRUD operation that the resource supports.
 * @typeParam TBase - The entry that `partial` is a deep-partial copy of.
 *
 * @public
 */
export type TCrudShapes<
    TShapes extends Partial<Record<TResourceOperation, unknown>>,
    TBase extends keyof TShapes,
> = TShapes & {
    /** The deep-partial form of the `TBase` entry. */
    readonly partial: TDeepPartial<TShapes[TBase]>;
};
