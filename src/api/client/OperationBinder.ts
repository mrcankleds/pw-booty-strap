// Binds the SDK functions of one API to Playwright, one operation at a time, so that a page which
// names an endpoint pays only for the operations of that endpoint.

import { ApiError, type IApiOperationRef } from './ApiError.ts';
import { failureError, failureOf, noResponse, signalOf, validated } from './call-errors.ts';
import {
    createAnonymousFetch,
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TCallObserver,
    type TPlaywrightFetch,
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

/** One generated SDK function. */
type TSdkFunction = (options: never) => Promise<unknown>;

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

/** What the binder reads of an API's definition, without the precise types of its operations. */
interface IBindableApi
    extends Pick<IApiDefinition, 'baseUrl' | 'includeErrorBody' | 'securitySchemes' | 'slug'>,
        Pick<IPlaywrightFetchOptions, 'auth'> {
    /** Method, path, security and response schema for each operation. */
    readonly operations: Readonly<Record<string, IOperationMeta>>;
    /** The generated SDK functions, by operation id. */
    readonly sdk: Readonly<Record<string, TSdkFunction>>;
}

/**
 * Prepares one API for calls through Playwright, and binds its operations by their id.
 *
 * @remarks
 * Each call passes `throwOnError: false`, the API's base URL and a Playwright-backed `fetch` to
 * the generated SDK function, then validates the response body with the operation's Zod schema.
 * That is the only response validation, since the SDK's is off. A mismatch throws an
 * `ApiValidationError`. The binder passes the operation id to the `fetch`, which picks the
 * credentials by it.
 *
 * @internal
 */
export class OperationBinder {
    /** The API. */
    readonly #api: IBindableApi;
    /** Its SDK functions, by operation id. */
    readonly #sdk: ReadonlyMap<string, TSdkFunction>;
    /** What requests are sent through. */
    readonly #request: TRequestSource;
    /** What to do with a redirect. */
    readonly #redirect: RequestInit['redirect'];
    /** Whether an `ApiError` message shows the response body. */
    readonly #includeBody: boolean;
    /** The credentials and settings that every `fetch` shares. */
    readonly #fetchOptions: IPlaywrightFetchOptions;
    /** Sends the calls that are checked. */
    readonly #fetch: TPlaywrightFetch;
    /** Sends raw calls, which never retry a `401`. */
    readonly #fetchOnce: TPlaywrightFetch;
    /** Sends raw calls without any credentials. */
    readonly #fetchAnonymously: TPlaywrightFetch;

    /**
     * Prepares an API.
     *
     * @param api - The generated API definition.
     * @param request - Usually `page.request` or the `request` fixture, or a function that opens one.
     * @param options - The credential context, the 401 retry switch and the error body switch.
     */
    public constructor(
        api: IBindableApi,
        request: TRequestSource,
        options: IInternalClientOptions,
    ) {
        this.#api = api;
        this.#sdk = new Map(Object.entries(api.sdk));
        this.#request = request;
        this.#redirect = options.redirect;
        this.#includeBody = options.includeErrorBody ?? api.includeErrorBody ?? false;
        this.#fetchOptions = {
            auth: api.auth,
            operations: api.operations,
            securitySchemes: api.securitySchemes,
            baseUrl: api.baseUrl,
            credentialContext: options.credentialContext,
            retryOnUnauthorized: options.retryOnUnauthorized,
            observer: options.observer,
            hasSavedLogin: options.hasSavedLogin,
        };
        this.#fetch = createPlaywrightFetch(request, this.#fetchOptions);
        this.#fetchOnce = createPlaywrightFetch(request, {
            ...this.#fetchOptions,
            retryOnUnauthorized: false,
        });
        this.#fetchAnonymously = createAnonymousFetch(this.#fetchOptions);
    }

    /**
     * Binds the call that checks its input and its response.
     *
     * @param id - The operation id.
     * @returns The call.
     * @throws An `Error` when the API has no such operation.
     */
    public bind(id: string): TBoundCall {
        const call = this.#caller(id);
        return async (options = {}) => {
            if (this.#api.operations[id]?.stream?.isOnly === true) {
                throw new Error(
                    `${id} answers with a stream, which may never end. Read it with \`stream\`, such as \`for await (const { data } of …stream())\`.`,
                );
            }
            const { operation, meta, result, sent } = await call(options, this.#fetch);
            const failure = failureOf(result);
            if (failure !== undefined) {
                throw failureError(operation, failure, options, sent, this.#includeBody);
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
    }

    /**
     * Binds the call that checks nothing and resolves for every status, for testing failures.
     *
     * @remarks
     * It goes through the same SDK function and `fetch`, so that its URL, body and credentials are
     * made in the same way and the path is still checked. It turns the SDK's request validation
     * off, and takes the response before the SDK can judge its status. It never retries a `401`,
     * because a test of a `401` must see it. When it is anonymous, the operation is treated as one
     * without security and sent through a temporary request context, since the given one can hold
     * cookies, headers and HTTP credentials of its own.
     *
     * @param id - The operation id.
     * @returns The call.
     * @throws An `Error` when the API has no such operation.
     */
    public raw(id: string): TBoundRawCall {
        const call = this.#caller(id);
        return async (options = {}) => {
            const through =
                'anonymous' in options && options.anonymous === true
                    ? this.#fetchAnonymously
                    : this.#fetchOnce;
            const inputs = Object.fromEntries(
                Object.entries(options).filter(([name]) => RAW_INPUTS.has(name)),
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
    }

    /**
     * Binds the call that opens the operation's stream.
     *
     * @param id - The operation id.
     * @returns The call.
     * @throws An `Error` when the API has no such operation.
     */
    public stream(id: string): TBoundStream {
        const call = this.#caller(id);
        const description = this.#api.operations[id]?.stream;
        const through = createPlaywrightFetch(this.#request, {
            ...this.#fetchOptions,
            streamType: description?.type,
        });
        return async (options = {}) => {
            if (description === undefined) {
                throw new Error(`${id} does not answer with a stream, as its schema says.`);
            }
            let received: Response | undefined;
            const { operation, result, sent } = await call(
                options,
                async (input, init, operationId) => {
                    received = await through(input, init, operationId);
                    // The SDK would wait for the end of the body.
                    return new Response(null, { status: 204 });
                },
            );
            if (received === undefined) {
                throw noResponse(operation, failureOf(result)?.body, options, sent);
            }
            const { status, ok } = received;
            if (!ok) {
                const { body } = await readRawResponse(received);
                throw new ApiError(operation, status, body, this.#includeBody);
            }
            return openStream(received, {
                operation,
                stream: description,
                signal: signalOf(options),
                check: async (data) => validated(operation, description.item, status, data),
            });
        };
    }

    /**
     * Finds the SDK function of an operation and prepares calls to it.
     *
     * @param id - The operation id.
     * @returns A function that calls it with some options, through a `fetch`.
     * @throws An `Error` when the API has no such operation.
     */
    #caller(id: string): (options: object, through: TPlaywrightFetch) => Promise<ISdkOutcome> {
        const sdkFunction = this.#sdk.get(id);
        if (sdkFunction === undefined) {
            throw new Error(`The API "${this.#api.slug}" has no operation "${id}".`);
        }
        return async (options, through) => {
            const meta = this.#api.operations[id];
            if (meta === undefined) {
                throw new Error(`The API "${this.#api.slug}" has no operation "${id}".`);
            }
            const operation = { operationId: id, method: meta.method, path: meta.path };
            const redirect = this.#redirect;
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
                return through(input, redirect === undefined ? init : { ...init, redirect }, id);
            };
            const sdkOptions = {
                ...options,
                baseUrl: this.#api.baseUrl,
                fetch: send,
                throwOnError: false,
            };
            try {
                const result: unknown = await Reflect.apply(sdkFunction, undefined, [sdkOptions]);
                return { operation, meta, result, sent };
            } catch (error: unknown) {
                throw noResponse(operation, error, options, sent);
            }
        };
    }
}
