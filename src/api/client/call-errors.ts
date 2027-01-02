// Turns what the SDK made of a call into the error that the caller sees.

import { ApiError, type IApiOperationRef } from './ApiError.ts';
import { ApiValidationError, isZodError } from './ApiValidationError.ts';
import type { IResponseSchema } from '../types/index.ts';

/**
 * Reads the error half of a hey-api result.
 *
 * @param value - What an SDK function resolved with.
 * @returns Whether it reports a failure, with the response status (`undefined` if no response
 *   was received).
 */
export function failureOf(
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
export function signalOf(options: object): AbortSignal | undefined {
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
export function noResponse(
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
export function failureError(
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
export async function validated(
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
