// Builds the client of one endpoint from the operations behind its HTTP methods.

import type { APIRequestContext } from '@playwright/test';
import {
    FILTER_MODES,
    type IApiDefinition,
    type IApiResult,
    type IEndpoint,
    type IEndpointForms,
    type IOperationMeta,
    type TFilterMode,
} from '../../types/index.ts';
import { parameterNames } from '../../path-pattern.ts';
import { OperationBinder, type IApiClientOptions } from '../OperationBinder.ts';
import {
    eitherCall,
    positionalCall,
    type IBoundForm,
    type TPositionalCall,
    type TSendForm,
} from './arguments.ts';
import { ApiStream, type IOpenStream } from '../stream/index.ts';
import { buildFilter } from './filter.ts';

/** The most endpoints that an error message lists. */
const LISTED_ENDPOINTS = 10;

/** The parts of a definition that an endpoint client is built from, without its precise types. */
type TEndpointSource = Pick<IApiDefinition, 'slug'> & {
    /** Method, path and response schema for each operation. */
    readonly operations: Readonly<Record<string, IOperationMeta>>;
    /** The endpoints, by path. */
    readonly endpoints?: Readonly<Record<string, IEndpoint<PropertyKey>>>;
};

/**
 * A method of an endpoint client, before the final typing. `filterBy` has none of the members.
 *
 * @internal
 */
export interface IPositionalMethod extends TPositionalCall {
    /** The same call, which also gives the response. */
    readonly withResponse?: TPositionalCall;
    /** The call without checks, which resolves for every status. */
    readonly raw?: TPositionalCall;
    /** The call that reads the answer while it arrives. */
    readonly stream?: (...args: readonly unknown[]) => ApiStream;
}

/**
 * Finds the operations on the items at one path, for a path such as `/users/{id}`.
 *
 * @param source - The API.
 * @param path - The path of the items.
 * @returns An endpoint with only those operations, or `undefined` when there are none.
 */
function findItems(source: TEndpointSource, path: string): IEndpoint<PropertyKey> | undefined {
    for (const { methods } of Object.values(source.endpoints ?? {})) {
        const items = Object.entries<IEndpointForms<PropertyKey>>(methods).flatMap(
            ([method, { item }]) =>
                item !== undefined && source.operations[String(item)]?.path === path
                    ? [[method, { item }] as const]
                    : [],
        );
        if (items.length > 0) {
            return { methods: Object.fromEntries(items) };
        }
    }
    return undefined;
}

/**
 * Finds an endpoint of an API.
 *
 * @param source - The API.
 * @param path - The path in the schema, of an endpoint or of its items.
 * @returns The endpoint.
 * @throws An `Error` that explains the fix when there is none.
 */
function findEndpoint(source: TEndpointSource, path: string): IEndpoint<PropertyKey> {
    const { slug, endpoints } = source;
    if (endpoints === undefined) {
        throw new Error(
            `The API "${slug}" describes no endpoints. Run \`pw-booty-strap generate-api\` again to add them.`,
        );
    }
    const endpoint = Object.hasOwn(endpoints, path) ? endpoints[path] : findItems(source, path);
    if (endpoint !== undefined) {
        return endpoint;
    }
    const parent = path.replace(/\/\{[^/{}]+\}$/u, '') || '/';
    if (parent !== path && Object.hasOwn(endpoints, parent)) {
        throw new Error(
            `The API "${slug}" has no endpoint "${path}". Use "${parent}" and pass the identifier to its methods, such as get(id).`,
        );
    }
    const known = Object.keys(endpoints);
    const listed = known.slice(0, LISTED_ENDPOINTS).map((name) => `"${name}"`);
    const more = known.length - listed.length;
    throw new Error(
        `The API "${slug}" has no endpoint "${path}". Its endpoints: ${listed.join(', ') || '(none)'}${more > 0 ? ` and ${String(more)} more` : ''}. If it is new, run \`pw-booty-strap generate-api\` again.`,
    );
}

/**
 * Picks what a method resolves with: the validated body, or the headers for `HEAD` and `OPTIONS`,
 * whose answer is in them.
 *
 * @param method - The lower-case method.
 * @returns The reader.
 */
function readerOf(method: string): (result: IApiResult<unknown>) => unknown {
    return method === 'head' || method === 'options'
        ? (result) => result.response.headers
        : (result) => result.data;
}

/**
 * Sends a call without checks.
 *
 * @param form - The operation.
 * @param options - The call options.
 * @returns The status, headers and body.
 */
const sendRaw: TSendForm = async (form, options) => form.raw(options);

/**
 * Opens the stream of an operation.
 *
 * @param form - The operation.
 * @param options - The call options.
 * @returns The open connection.
 */
const openForm: TSendForm<IOpenStream> = async (form, options) => form.stream(options);

/**
 * Makes a method that gives a stream at once, and sends the request when somebody reads it.
 *
 * @param open - Sends the request.
 * @returns The method.
 */
function streamWith(
    open: TPositionalCall<IOpenStream>,
): (...args: readonly unknown[]) => ApiStream {
    return (...args) => new ApiStream(async () => open(...args));
}

/**
 * Builds the client of one endpoint.
 *
 * @param source - The API.
 * @param binder - Binds an operation of the API; only this endpoint's are bound.
 * @param path - The path in the schema, of an endpoint or of its items.
 * @param mode - How `filterBy` finds its matches.
 * @returns An object with one function per HTTP method, each with `withResponse` and `raw`, and
 *   `filterBy` when it lists objects.
 * @throws An `Error` when the API has no such endpoint, or the filter mode is unknown.
 *
 * @internal
 */
export function buildEndpointClient(
    source: TEndpointSource,
    binder: Pick<OperationBinder, 'bind' | 'raw' | 'stream'>,
    path: string,
    mode: TFilterMode,
): Readonly<Record<string, IPositionalMethod>> {
    const endpoint = findEndpoint(source, path);
    if (!FILTER_MODES.includes(mode)) {
        throw new Error(
            `The filter mode "${mode}" is unknown. Use one of ${FILTER_MODES.map((name) => `"${name}"`).join(', ')}.`,
        );
    }
    /**
     * Binds one form of a method.
     *
     * @param id - The operation id, when the endpoint has the form.
     * @returns The bound operation, or `undefined`.
     */
    const boundForm = (id: PropertyKey | undefined): IBoundForm | undefined => {
        if (id === undefined) {
            return undefined;
        }
        const name = String(id);
        const call = binder.bind(name);
        const meta = source.operations[name];
        if (meta === undefined) {
            throw new Error(`The API "${source.slug}" has no operation "${name}".`);
        }
        const parameters = parameterNames(meta.path);
        return { call, raw: binder.raw(name), stream: binder.stream(name), meta, parameters };
    };
    const client: Record<string, IPositionalMethod> = {};
    for (const [method, forms] of Object.entries<IEndpointForms<PropertyKey>>(endpoint.methods)) {
        const read = readerOf(method);
        const collection = boundForm(forms.collection);
        const item = boundForm(forms.item);
        const form = collection ?? item;
        if (form === undefined) {
            continue;
        }
        const streams = [collection, item].some((each) => each?.meta.stream !== undefined);
        /**
         * Builds the method for one way of sending it.
         *
         * @typeParam TResult - What the call resolves with.
         * @param send - Sends the call, and picks what it resolves with.
         * @returns The call, for whichever forms the method has.
         */
        const callWith = <TResult>(send: TSendForm<TResult>): TPositionalCall<TResult> =>
            collection !== undefined && item !== undefined
                ? eitherCall(collection, item, send)
                : positionalCall(form, send);
        /**
         * Sends a call, and picks what the plain method resolves with.
         *
         * @param target - The operation.
         * @param options - The call options.
         * @returns The validated body or the headers.
         */
        const sendPlain: TSendForm = async (target, options) => read(await target.call(options));
        client[method] = Object.assign(callWith(sendPlain), {
            withResponse: callWith(async (target, options) => {
                const result = await target.call(options);
                return { data: read(result), response: result.response };
            }),
            raw: callWith(sendRaw),
            ...(streams ? { stream: streamWith(callWith(openForm)) } : {}),
        });
        if (method === 'get' && collection !== undefined && endpoint.list !== undefined) {
            client['filterBy'] = buildFilter(
                endpoint.list,
                mode,
                positionalCall(collection, sendPlain),
                collection.parameters.length > 0,
            );
        }
    }
    return client;
}

/**
 * Creates the client of one endpoint, binding only that endpoint's operations. Pages with an
 * `endpoint` use it.
 *
 * @param definition - The API.
 * @param request - Usually `page.request`.
 * @param path - The path in the schema, of an endpoint or of its items.
 * @param options - The client options, and the filter mode when the page sets one.
 * @returns The endpoint's client.
 * @throws An `Error` when the API has no such endpoint, or the filter mode is unknown.
 *
 * @internal
 */
export function createEndpointClient(
    definition: IApiDefinition,
    request: APIRequestContext,
    path: string,
    options: IApiClientOptions & {
        /** How `filterBy` finds its matches; the API's own mode when left out. */
        readonly filter?: TFilterMode | undefined;
    },
): Readonly<Record<string, IPositionalMethod>> {
    return buildEndpointClient(
        definition,
        new OperationBinder(definition, request, options),
        path,
        options.filter ?? definition.filter ?? 'auto',
    );
}
