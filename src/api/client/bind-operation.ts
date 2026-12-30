// Binds the SDK functions of one API to Playwright, one operation at a time, so that a page which
// names an endpoint pays only for the operations of that endpoint.

import { ApiError, type IApiOperationRef } from './ApiError.ts';
import { ApiValidationError, isZodError } from './ApiValidationError.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TCallObserver,
    type TPlaywrightFetch,
    discard,
    newCleanContext,
    type TRequestSource,
} from './fetch/index.ts';
import { readRawResponse } from './raw-response.ts';
import { openStream, type IOpenStream } from './stream/index.ts';
import type {
    IApiDefinition,
    IApiResult,
    ICredentialContext,
    IOperationMeta,
    IRawResponse,
    IResponseSchema,
    TOperationTypes,
} from '../types/index.ts';

/**
 * One bound operation, before the final typing.
 *
 * @internal
 */
export type TBoundCall = (options?: object) => Promise<IApiResult<unknown>>;

/**
 * One bound operation that checks nothing and resolves for every status, before the final typing.
 *
 * @internal
 */
export type TBoundRawCall = (options?: object) => Promise<IRawResponse>;

/**
 * One bound operation that answers with a stream, before the final typing.
 *
 * @internal
 */
export type TBoundStream = (options?: object) => Promise<IOpenStream>;

/**
 * Binds the operations of an API by their id.
 *
 * @internal
 */
export interface IBindOperation {
    /** Binds the call that checks its input and its response. */
    (id: string): TBoundCall;
    /** Binds the call that checks neither, for testing failures. */
    readonly raw: (id: string) => TBoundRawCall;
    /** Binds the call that opens the operation's stream. */
    readonly stream: (id: string) => TBoundStream;
}

/** The inputs that a raw call passes to the SDK; the binder decides everything else. */
const RAW_INPUTS: ReadonlySet<string> = new Set(['path', 'query', 'headers', 'body', 'signal']);

/** What the SDK made of one call. */
interface ISdkOutcome {
    /** The operation, for errors. */
    readonly operation: IApiOperationRef;
    /** Its metadata. */
    readonly meta: IOperationMeta;
    /** What the SDK function resolved with. */
    readonly result: unknown;
    /** Whether the SDK got as far as calling the adapter. */
    readonly sent: boolean;
}

/**
 * Checks the shape of a successful hey-api result.
 *
 * @param value - What an SDK function resolved with.
 * @returns Whether it holds `data`, `request` and `response`.
 */
function isCallResult(value: unknown): value is IApiResult<unknown> {
    return (
        typeof value === 'object' &&
        value !== null &&
        'data' in value &&
        'request' in value &&
        value.request instanceof Request &&
        'response' in value &&
        value.response instanceof Response
    );
}

/**
 * Reads the error half of a hey-api result.
 *
 * @param value - What an SDK function resolved with.
 * @returns Whether it reports a failure, with the response status (`undefined` if no response
 *   was received).
 */
function failureOf(
    value: unknown,
): { readonly status: number | undefined; readonly body: unknown } | undefined {
    if (typeof value !== 'object' || value === null || !('error' in value)) {
        return undefined;
    }
    const status =
        'response' in value && value.response instanceof Response
            ? value.response.status
            : undefined;
    return { status, body: value.error };
}

/**
 * Builds the error for a successful response whose body could not be read as JSON.
 *
 * @remarks
 * The platform's `SyntaxError` quotes the body, which can hold secrets, so it is not kept as the
 * cause.
 *
 * @param operation - The operation.
 * @returns The error to throw.
 */
function unreadableBody(operation: IApiOperationRef): Error {
    const { operationId, method, path } = operation;
    return new Error(
        `${operationId} returned a body that is not valid JSON: ${method} ${path}. Use \`raw\` to read it as it is.`,
    );
}

/**
 * Replaces an error whose own message is unclear, or quotes a value.
 *
 * @param operation - The operation.
 * @param error - What went wrong.
 * @param sent - Whether the SDK got as far as calling the adapter.
 * @returns The error to throw instead, or `undefined` to describe the original one.
 */
function clearerError(
    operation: IApiOperationRef,
    error: unknown,
    sent: boolean,
): Error | undefined {
    if (sent) {
        return error instanceof SyntaxError ? unreadableBody(operation) : undefined;
    }
    if (isZodError(error)) {
        return new ApiValidationError(operation, undefined, error);
    }
    return error instanceof TypeError
        ? new Error(
              `${operation.operationId} failed before a response was received: the request could not be built. Check the base URL, parameters, body and header values.`,
          )
        : undefined;
}

/**
 * Finds the abort signal of a call.
 *
 * @param options - The call options.
 * @returns The signal, if the caller gave one.
 */
function signalOf(options: object): AbortSignal | undefined {
    return 'signal' in options && options.signal instanceof AbortSignal
        ? options.signal
        : undefined;
}

/**
 * Describes a failure that produced no HTTP response.
 *
 * @remarks
 * The adapter's own errors are already free of credentials, so once it has been called the
 * original error is kept as the `cause`. Before that, a `TypeError` comes from the platform
 * rejecting the SDK's URL or headers and quotes the value, so it is replaced. An aborted call
 * rethrows its signal's reason unchanged. When the SDK's own validation rejects the input before
 * sending, the result is an {@link ApiValidationError} without a status.
 *
 * @param operation - The operation.
 * @param error - What went wrong.
 * @param options - The call options, for the abort signal.
 * @param sent - Whether the SDK got as far as calling the adapter.
 * @returns The error to throw.
 */
function noResponse(
    operation: IApiOperationRef,
    error: unknown,
    options: object,
    sent: boolean,
): unknown {
    const id = operation.operationId;
    const signal = signalOf(options);
    if (signal?.aborted === true) {
        return signal.reason;
    }
    if (error instanceof ApiError) {
        return error;
    }
    const clearer = clearerError(operation, error, sent);
    if (clearer !== undefined) {
        return clearer;
    }
    const reason = error instanceof Error ? error.message : 'unknown error';
    return new Error(`${id} failed before a response was received: ${reason}`, {
        cause: error,
    });
}

/**
 * Builds the error for a failure that the SDK reported instead of throwing.
 *
 * @param operation - The operation.
 * @param failure - The failure that {@link failureOf} read.
 * @param options - The call options, for the abort signal.
 * @param sent - Whether the SDK got as far as calling the adapter.
 * @param includeBody - Whether an {@link ApiError} message shows the response body.
 * @returns The error to throw.
 */
function failureError(
    operation: IApiOperationRef,
    failure: NonNullable<ReturnType<typeof failureOf>>,
    options: object,
    sent: boolean,
    includeBody: boolean,
): unknown {
    const id = operation.operationId;
    if (failure.status === undefined) {
        return noResponse(operation, failure.body, options, sent);
    }
    // A successful status with an error means that the SDK could not read the
    // body, so that error is the useful one.
    if (failure.status >= 200 && failure.status < 300) {
        if (failure.body instanceof SyntaxError) {
            return unreadableBody(operation);
        }
        return failure.body instanceof Error
            ? failure.body
            : new Error(`${id} returned an invalid response.`, { cause: failure.body });
    }
    return new ApiError(operation, failure.status, failure.body, includeBody);
}

/**
 * Validates a successful response body, or an item of a stream.
 *
 * @param operation - The operation.
 * @param schema - The schema to check it with.
 * @param status - The response status.
 * @param data - What was read.
 * @returns The parsed value.
 * @throws An {@link ApiValidationError} when the body does not match the schema.
 */
async function validated(
    operation: IApiOperationRef,
    schema: IResponseSchema,
    status: number,
    data: unknown,
): Promise<unknown> {
    try {
        return await schema.parseAsync(data);
    } catch (error: unknown) {
        throw isZodError(error) ? new ApiValidationError(operation, status, error) : error;
    }
}

/**
 * Options for {@link createApiClient}.
 *
 * @public
 */
export interface IApiClientOptions {
    /** What credential suppliers are called with, such as the test's identity. */
    readonly credentialContext?: ICredentialContext | undefined;
    /**
     * Whether a `401` is retried once with renewed credentials.
     *
     * @defaultValue `true`.
     */
    readonly retryOnUnauthorized?: boolean | undefined;
    /**
     * Whether an `ApiError`'s message shows the response body, as shortened JSON. Bodies can hold
     * secrets, so turn it on only where messages and reports may hold them.
     *
     * @defaultValue The API's `includeErrorBody`, or else `false`.
     */
    readonly includeErrorBody?: boolean | undefined;
}

/**
 * The settings that only this package's own fixtures pass to a client.
 *
 * @internal
 */
export interface IInternalClientOptions extends IApiClientOptions {
    /**
     * Is told about each request, for clean-up.
     */
    readonly observer?: TCallObserver | undefined;
    /**
     * Whether the request context holds the saved login of whoever calls, which then takes the place
     * of a missing credential.
     */
    readonly hasSavedLogin?: boolean | undefined;
    /**
     * What to do with a redirect.
     *
     * @defaultValue `'follow'`.
     */
    readonly redirect?: RequestInit['redirect'];
}

/**
 * Prepares one API for calls through Playwright.
 *
 * @remarks
 * Each call passes `throwOnError: false`, the API's base URL and a Playwright-backed `fetch` to
 * the generated SDK function, then validates the response body with the operation's Zod schema.
 * That is the only response validation, since the SDK's is off. A mismatch throws an
 * {@link ApiValidationError}. The binder passes the operation id to the `fetch`, which picks the
 * credentials by it.
 *
 * A raw call goes through the same SDK function and `fetch`, so that its URL, body and credentials
 * are made in the same way and the path is still checked. It turns the SDK's request validation
 * off, and takes the response before the SDK can judge its status. It never retries a `401`,
 * because a test of a `401` must see it. When it is anonymous, the operation is treated as one
 * without security and sent through a temporary request context, since the given one can hold
 * cookies, headers and HTTP credentials of its own.
 *
 * @typeParam TOperations - The API's operation types.
 * @param definition - The generated API definition.
 * @param request - Usually `page.request` or the `request` fixture, or a function that opens one.
 * @param options - The credential context, the 401 retry switch and the error body switch.
 * @returns A function that binds an operation by its id, and its `raw` twin. Both throw an `Error`
 *   when the API has no such operation.
 *
 * @internal
 */
export function createBinder<TOperations extends TOperationTypes<keyof TOperations>>(
    definition: Pick<
        IApiDefinition<string, TOperations>,
        'auth' | 'baseUrl' | 'includeErrorBody' | 'operations' | 'sdk' | 'securitySchemes' | 'slug'
    >,
    request: TRequestSource,
    options: IInternalClientOptions,
): IBindOperation {
    const fetchOptions: IPlaywrightFetchOptions = {
        auth: definition.auth,
        operations: definition.operations,
        securitySchemes: definition.securitySchemes,
        baseUrl: definition.baseUrl,
        credentialContext: options.credentialContext,
        retryOnUnauthorized: options.retryOnUnauthorized,
        observer: options.observer,
        hasSavedLogin: options.hasSavedLogin,
    };
    const fetch = createPlaywrightFetch(request, fetchOptions);
    const fetchOnce = createPlaywrightFetch(request, {
        ...fetchOptions,
        retryOnUnauthorized: false,
    });
    const operations: Readonly<Record<string, IOperationMeta>> = definition.operations;
    const sdk = new Map(Object.entries<(options: never) => Promise<unknown>>(definition.sdk));
    const includeBody = options.includeErrorBody ?? definition.includeErrorBody ?? false;
    /**
     * Finds the SDK function of an operation and prepares calls to it.
     *
     * @param id - The operation id.
     * @returns A function that calls it with some options, through a `fetch`.
     * @throws An `Error` when the API has no such operation.
     */
    const caller = (
        id: string,
    ): ((callOptions: object, through: TPlaywrightFetch) => Promise<ISdkOutcome>) => {
        const sdkFunction = sdk.get(id);
        if (sdkFunction === undefined) {
            throw new Error(`The API "${definition.slug}" has no operation "${id}".`);
        }
        return async (callOptions, through) => {
            const meta = operations[id];
            if (meta === undefined) {
                throw new Error(`The API "${definition.slug}" has no operation "${id}".`);
            }
            const operation: IApiOperationRef = {
                operationId: id,
                method: meta.method,
                path: meta.path,
            };
            let sent = false;
            /**
             * Notes that the SDK built the request, then sends it.
             *
             * @param input - The request.
             * @param init - Its options.
             * @returns The response.
             */
            const send: TPlaywrightFetch = async (input, init) => {
                sent = true;
                const { redirect } = options;
                return through(input, redirect === undefined ? init : { ...init, redirect }, id);
            };
            let result: unknown;
            try {
                result = await Reflect.apply(sdkFunction, undefined, [
                    {
                        ...callOptions,
                        baseUrl: definition.baseUrl,
                        fetch: send,
                        throwOnError: false,
                    },
                ]);
            } catch (error: unknown) {
                throw noResponse(operation, error, callOptions, sent);
            }
            return { operation, meta, result, sent };
        };
    };
    /**
     * Sends one request as nobody.
     *
     * @param input - The request.
     * @param init - Its options.
     * @param id - The operation id.
     * @returns The response.
     */
    const fetchAnonymously: TPlaywrightFetch = async (input, init, id = '') => {
        const meta = operations[id];
        const context = await newCleanContext();
        try {
            return await createPlaywrightFetch(context, {
                ...fetchOptions,
                operations: meta === undefined ? {} : { [id]: { ...meta, security: [] } },
            })(input, init, id);
        } finally {
            await discard(context);
        }
    };
    /**
     * Binds the call that checks its input and its response.
     *
     * @param id - The operation id.
     * @returns The call.
     */
    const bind = (id: string): TBoundCall => {
        const call = caller(id);
        return async (callOptions = {}) => {
            if (operations[id]?.stream?.isOnly === true) {
                throw new Error(
                    `${id} answers with a stream, which may never end. Read it with \`stream\`, such as \`for await (const { data } of …stream())\`.`,
                );
            }
            const { operation, meta, result, sent } = await call(callOptions, fetch);
            const failure = failureOf(result);
            if (failure !== undefined) {
                throw failureError(operation, failure, callOptions, sent, includeBody);
            }
            if (!isCallResult(result)) {
                throw new Error(`The SDK function "${id}" did not return a result.`);
            }
            // A bodyless response reaches the SDK as `null`; the schema sees `undefined`.
            const data = result.response.body === null ? undefined : result.data;
            return {
                ...result,
                data: await validated(operation, meta.response, result.response.status, data),
            };
        };
    };
    /**
     * Binds the call that checks nothing and resolves for every status.
     *
     * @param id - The operation id.
     * @returns The call.
     */
    const raw = (id: string): TBoundRawCall => {
        const call = caller(id);
        return async (callOptions = {}) => {
            const through =
                'anonymous' in callOptions && callOptions.anonymous === true
                    ? fetchAnonymously
                    : fetchOnce;
            const inputs = Object.fromEntries(
                Object.entries(callOptions).filter(([name]) => RAW_INPUTS.has(name)),
            );
            let received: IRawResponse | undefined;
            const { operation, result, sent } = await call(
                // The SDK spreads the call's options over its own, so this removes its validator.
                { ...inputs, requestValidator: undefined },
                async (input, init, operationId) => {
                    received = await readRawResponse(await through(input, init, operationId));
                    // The SDK would parse the body and turn some statuses into errors.
                    return new Response(null, { status: 204 });
                },
            );
            if (received === undefined) {
                throw noResponse(operation, failureOf(result)?.body, inputs, sent);
            }
            return received;
        };
    };
    /**
     * Binds the call that opens the operation's stream.
     *
     * @param id - The operation id.
     * @returns The call.
     */
    const stream = (id: string): TBoundStream => {
        const call = caller(id);
        const description = operations[id]?.stream;
        const through = createPlaywrightFetch(request, {
            ...fetchOptions,
            streamType: description?.type,
        });
        return async (callOptions = {}) => {
            if (description === undefined) {
                throw new Error(`${id} does not answer with a stream, as its schema says.`);
            }
            let received: Response | undefined;
            const { operation, result, sent } = await call(
                callOptions,
                async (input, init, operationId) => {
                    received = await through(input, init, operationId);
                    // The SDK would wait for the end of the body.
                    return new Response(null, { status: 204 });
                },
            );
            if (received === undefined) {
                throw noResponse(operation, failureOf(result)?.body, callOptions, sent);
            }
            const { status, ok } = received;
            if (!ok) {
                const { body } = await readRawResponse(received);
                throw new ApiError(operation, status, body, includeBody);
            }
            return openStream(received, {
                operation,
                stream: description,
                signal: signalOf(callOptions),
                check: async (data) => validated(operation, description.item, status, data),
            });
        };
    };
    return Object.assign(bind, { raw, stream });
}
