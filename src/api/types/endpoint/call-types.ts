// One form of an endpoint method: what it takes beside the input, and what it gives.

import type { ICallControls, IOperationTypes, TOperationTypes } from '../operation-types.ts';
import type { TOnlyStreams, TStreamMember } from '../stream-types.ts';
import type { TEndpointArgs, TRawArgs } from './argument-types.ts';

/**
 * What `withResponse` resolves with: the checked result of a call, and the response it came from.
 *
 * @typeParam TData - What the plain call resolves with.
 *
 * @public
 */
export interface IEndpointResult<TData> {
    /** What the plain call resolves with: usually the validated response body. */
    readonly data: TData;
    /** The response, for its status and headers. Its body has already been read into `data`. */
    readonly response: Response;
}

/**
 * What `raw` resolves with, whatever the status is.
 *
 * @public
 */
export interface IRawResponse {
    /** The HTTP status, such as `404`. */
    readonly status: number;
    /** The response headers. */
    readonly headers: Headers;
    /**
     * The response body, which nothing has validated: the parsed value when it is JSON, a `Blob`
     * when it is not text, `undefined` when it is empty, and otherwise the text.
     */
    readonly body: unknown;
}

/**
 * The options that `raw` takes last. Nothing in them is checked against the schema.
 *
 * @public
 */
export interface IRawOptions extends ICallControls {
    /**
     * Whether to send the request as nobody: without the API's credentials, and without the
     * cookies, extra headers and HTTP credentials of the test. Playwright's `clientCertificates` are
     * still sent, because a server that requires one would not answer at all.
     *
     * @defaultValue `false`.
     */
    readonly anonymous?: boolean;
    /** Query parameters, with any names and values. */
    readonly query?: Readonly<Record<string, unknown>>;
    /** Header parameters, with any names and values. */
    readonly headers?: Readonly<Record<string, unknown>>;
}

/**
 * One form of an endpoint method. Call it for the validated result, or use one of its members to
 * see more of the response.
 *
 * @example
 * ```ts
 * const users = api.shop.endpoint('/users');
 * const ada = await users.get(1);
 * const { data, response } = await users.get.withResponse(1);
 * const { status } = await users.get.raw(1, { anonymous: true });
 * ```
 *
 * @typeParam TArgs - The arguments of the call.
 * @typeParam TData - What the call resolves with.
 * @typeParam TRaw - The arguments of `raw`.
 *
 * @public
 */
export interface IEndpointCall<
    TArgs extends readonly unknown[],
    TData,
    TRaw extends readonly unknown[],
> {
    /**
     * Sends the request, and checks the input and the response against the schema.
     *
     * @returns The validated response body, or the `Headers` for `head` and `options`.
     * @throws An `ApiError` for an error status, and an `ApiValidationError` when the input or the
     * response does not match the schema.
     */
    (...args: TArgs): Promise<TData>;
    /**
     * Makes the same call, with the same checks, and also gives the response, for its status and
     * headers.
     *
     * @returns The result of the plain call as `data`, and the `response`.
     * @throws Whatever the plain call rejects with.
     */
    readonly withResponse: (...args: TArgs) => Promise<IEndpointResult<TData>>;
    /**
     * Sends any input and gives back whatever the API answers, to test how the API fails.
     *
     * @remarks
     * Neither the input nor the response is checked against the schema, and no status is an error.
     * The arguments keep the order of the plain call, so a method with a body takes its options
     * second: `post.raw(undefined, { anonymous: true })` sends no body. When a method works on both
     * the endpoint and its items, a plain value that comes first is an identifier.
     *
     * One call is one attempt: a `401` is returned as it is, and does not renew the credentials,
     * whatever `retryOnUnauthorized` says. Redirects are followed, as in the plain call.
     *
     * An identifier must still lead to the path of the operation, so an empty one, `"."` and `".."`
     * are refused.
     *
     * @returns The status, the headers and the body.
     * @throws An `Error` only when there is no response: the request could not be built or sent, a
     * credential is missing, or the call was aborted.
     */
    readonly raw: (...args: TRaw) => Promise<IRawResponse>;
}

/**
 * The calls of one operation: without the plain call and `withResponse` when it only streams, and with
 * `stream` when it can.
 *
 * @typeParam TOperation - The operation's types.
 * @typeParam TMethod - The HTTP method.
 *
 * @public
 */
export type TOperationCall<
    TOperation extends IOperationTypes,
    TMethod,
> = (TOnlyStreams<TOperation> extends true
    ? Pick<IEndpointCall<[], unknown, TRawArgs<TOperation['request']>>, 'raw'>
    : IEndpointCall<
          TEndpointArgs<TOperation['request']>,
          TMethod extends 'head' | 'options' ? Headers : TOperation['response'],
          TRawArgs<TOperation['request']>
      >) &
    TStreamMember<TOperation, TEndpointArgs<TOperation['request']>>;

/**
 * One form of an endpoint method, or `unknown` when the endpoint does not have it.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TId - The operation id behind the form.
 * @typeParam TMethod - The HTTP method.
 *
 * @public
 */
export type TFormCall<TOperations extends TOperationTypes<keyof TOperations>, TId, TMethod> = [
    TId,
] extends [never]
    ? unknown
    : TId extends keyof TOperations
      ? TOperationCall<TOperations[TId], TMethod>
      : unknown;
