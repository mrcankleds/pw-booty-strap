// The typed client of a GraphQL API: each query and mutation is a call, sent through Playwright.

import { isRecord, isUnknownArray } from '../../../lib/values/index.ts';
import type {
    IGraphqlAnswer,
    IGraphqlClient,
    IGraphqlDefinition,
    IGraphqlErrorDetails,
    IGraphqlFieldMeta,
    IGraphqlRawOptions,
    IGraphqlSchema,
    IGraphqlSendOptions,
} from '../../types/index.ts';
import type { IApiClientOptions, IInternalClientOptions } from '../bind-operation.ts';
import {
    createAnonymousFetch,
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TRequestSource,
} from '../fetch/index.ts';
import { readRawResponse } from '../raw-response.ts';
import { GraphqlError } from './GraphqlError.ts';
import { shapeAnswer, writeDocument, type IDocument } from './write-document.ts';

/** The id that every request is sent under. A GraphQL API has one address for everything. */
const OPERATION = 'graphql';

/** What a call was given, once it is known which is which. */
interface ICallInputs {
    /** The arguments. */
    readonly args: unknown;
    /** The fields to ask for. */
    readonly selection: unknown;
    /** The options. */
    readonly options: IGraphqlRawOptions;
}

/**
 * Tells the inputs of a call apart: a field takes arguments and a selection only when it has them.
 *
 * @param meta - The field.
 * @param inputs - What the call was given.
 * @returns The inputs.
 */
function readInputs(meta: IGraphqlFieldMeta, inputs: readonly unknown[]): ICallInputs {
    const rest = [...inputs];
    const args = meta.args === undefined ? undefined : rest.shift();
    const selection = meta.type === undefined ? undefined : rest.shift();
    const [options] = rest;
    return { args, selection, options: isRecord(options) ? options : {} };
}

/**
 * Reads one error of an answer, which may leave out anything but its message.
 *
 * @param error - The error.
 * @returns Its details.
 */
function errorDetails(error: unknown): IGraphqlErrorDetails {
    const { message, path, extensions } = isRecord(error) ? error : {};
    const extra = isRecord(extensions) ? extensions : {};
    return {
        message: typeof message === 'string' ? message : 'The API gave no message.',
        code: typeof extra['code'] === 'string' ? extra['code'] : undefined,
        path: isUnknownArray(path)
            ? path.filter((step) => typeof step === 'string' || typeof step === 'number')
            : [],
        extensions: extra,
    };
}

/**
 * Reads the answer of a GraphQL API.
 *
 * @param response - The response.
 * @returns The answer, without data and errors when it is something else, such as a page.
 */
async function readAnswer(response: Response): Promise<IGraphqlAnswer> {
    const { status, headers, body } = await readRawResponse(response);
    const { data, errors } = isRecord(body) ? body : {};
    return {
        status,
        headers,
        data: isRecord(data) || data === null ? data : undefined,
        errors: isUnknownArray(errors) ? errors.map(errorDetails) : [],
    };
}

/**
 * Creates the typed client for one GraphQL API, sending its requests through Playwright.
 *
 * @remarks
 * The token of the test's identity is sent when it has one. A GraphQL schema does not say what needs a
 * sign-in, so without one the request is sent all the same, with the cookies of the request context.
 *
 * @example
 * ```ts
 * import { test } from '@playwright/test';
 * import { createGraphqlClient } from 'pw-booty-strap/api';
 * // Written by `generate-api` for a GraphQL API with the slug `reviews`.
 * import { REVIEWS_API } from './api/reviews/index.ts';
 *
 * test('lists the products', async ({ request }) => {
 *     const reviews = createGraphqlClient(REVIEWS_API, request);
 *     const products = await reviews.query.products({ id: true, name: true });
 * });
 * ```
 *
 * @typeParam TSchema - The types of its schema.
 * @param definition - The generated API definition.
 * @param request - Usually `page.request` or the `request` fixture, or a function that opens one.
 * @param options - The credential context, the 401 retry switch and the error body switch.
 * @returns The typed client.
 *
 * @public
 */
export function createGraphqlClient<TSchema extends IGraphqlSchema>(
    definition: IGraphqlDefinition<string, TSchema>,
    request: TRequestSource,
    options: IApiClientOptions = {},
): IGraphqlClient<TSchema> {
    const internal: IInternalClientOptions = options;
    const { graphql: meta, baseUrl } = definition;
    const fetchOptions: IPlaywrightFetchOptions = {
        auth: definition.auth,
        // The empty group sends a request without a token when there is none.
        operations: { [OPERATION]: { method: 'POST', path: '/', security: [['token'], []] } },
        securitySchemes: definition.securitySchemes,
        baseUrl,
        credentialContext: options.credentialContext,
        hasSavedLogin: internal.hasSavedLogin,
    };
    const { retryOnUnauthorized } = options;
    const fetch = createPlaywrightFetch(request, { ...fetchOptions, retryOnUnauthorized });
    const fetchOnce = createPlaywrightFetch(request, {
        ...fetchOptions,
        retryOnUnauthorized: false,
    });
    const fetchAnonymously = createAnonymousFetch(fetchOptions);
    const includeMessages = options.includeErrorBody ?? definition.includeErrorBody ?? false;
    /**
     * Sends a document.
     *
     * @param document - The document.
     * @param controls - The abort signal, and who sends it.
     * @param through - What it is sent through when it is not sent as nobody.
     * @returns The answer.
     */
    const post = async (
        document: IDocument,
        controls: IGraphqlRawOptions,
        through = fetchOnce,
    ): Promise<IGraphqlAnswer> => {
        const { anonymous, signal } = controls;
        const send = anonymous === true ? fetchAnonymously : through;
        const response = await send(
            baseUrl,
            {
                method: 'POST',
                headers: {
                    accept: 'application/graphql-response+json, application/json;q=0.9',
                    'content-type': 'application/json',
                },
                body: JSON.stringify(document),
                ...(signal === undefined ? {} : { signal }),
            },
            OPERATION,
        );
        return readAnswer(response);
    };
    /**
     * Makes the call of one query or mutation.
     *
     * @param kind - Which of the two it is.
     * @param field - Its name.
     * @param fieldMeta - What the schema says about it.
     * @returns The call, with its `raw` twin.
     */
    const callOf = (
        kind: keyof IGraphqlSchema,
        field: string,
        fieldMeta: IGraphqlFieldMeta,
    ): object => {
        const call = async (...inputs: readonly unknown[]): Promise<unknown> => {
            const { args, selection, options: controls } = readInputs(fieldMeta, inputs);
            const document = writeDocument(meta, { kind, field, args, selection });
            const answer = await post(document, { ...controls, anonymous: false }, fetch);
            if (answer.errors.length > 0 || !answer.data) {
                throw new GraphqlError(kind, field, answer, includeMessages);
            }
            return shapeAnswer(answer.data[field], selection);
        };
        const raw = async (...inputs: readonly unknown[]): Promise<IGraphqlAnswer> => {
            const { args, selection, options: controls } = readInputs(fieldMeta, inputs);
            return post(writeDocument(meta, { kind, field, args, selection }), controls);
        };
        return Object.assign(call, { raw });
    };
    /**
     * Makes the calls of every query or mutation.
     *
     * @param kind - Which of the two.
     * @returns The calls, by name.
     */
    const callsOf = (kind: keyof IGraphqlSchema): Readonly<Record<string, object>> =>
        Object.fromEntries(
            Object.entries(meta.fields[meta[kind] ?? ''] ?? {}).map(([field, fieldMeta]) => [
                field,
                callOf(kind, field, fieldMeta),
            ]),
        );
    const send = async (
        query: string,
        { variables = {}, ...controls }: IGraphqlSendOptions = {},
    ): Promise<IGraphqlAnswer> => post({ query, variables }, controls);
    // The generator writes the names in `meta` and the types in `TSchema` from the same schema, which
    // TypeScript cannot see, so the assertion only restores what generation guarantees.
    return {
        query: callsOf('query'),
        mutation: callsOf('mutation'),
        send,
    } as unknown as IGraphqlClient<TSchema>;
}

/**
 * Whether a definition is that of a GraphQL API.
 *
 * @param definition - The definition.
 * @returns `true` when it has a GraphQL schema.
 *
 * @internal
 */
export function isGraphqlDefinition(definition: object): definition is IGraphqlDefinition {
    return 'graphql' in definition;
}
