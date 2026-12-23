import type { THttpMethod } from '../types/index.ts';

/**
 * The most characters of a response body that an {@link ApiError} message shows.
 *
 * @internal
 */
const BODY_LIMIT = 1000;

/**
 * Which operation an API error is about. It holds the path template, never the real URL, because a
 * URL can hold secrets.
 *
 * @public
 */
export interface IApiOperationRef {
    /** The SDK function name of the operation. */
    readonly operationId: string;
    /** The HTTP method. */
    readonly method: THttpMethod;
    /** The path template, such as `"/users/{id}"`. */
    readonly path: string;
}

/**
 * Renders an error body for a message.
 *
 * @param body - The parsed error body.
 * @returns A line with the body as JSON, shortened when it is long, or nothing without a body.
 */
function bodyLine(body: unknown): string {
    if (body === undefined) {
        return '';
    }
    const json = JSON.stringify(body);
    const shown = json.length > BODY_LIMIT ? `${json.slice(0, BODY_LIMIT)}…` : json;
    return `\nResponse body: ${shown}`;
}

/**
 * Thrown by a typed API client when the server answers with an error status.
 *
 * @remarks
 * Only real HTTP responses become an `ApiError`, so `status` is always an HTTP status. Failures
 * without a response (an empty credential, a refused connection) reject with a plain `Error` that
 * names the operation. Its `cause`, when it has one, is free of URLs and headers from the
 * transport. A request or response that does not match the schema rejects with an
 * {@link ApiValidationError}.
 *
 * The message names the operation, the status, the method and the path template. It leaves the
 * response body out, which can hold secrets, unless `includeErrorBody` is `true`.
 *
 * @example
 * ```ts
 * await expect(api.users.getUserById({ path: { id: 7 } })).rejects.toBeInstanceOf(ApiError);
 * ```
 *
 * @public
 */
export class ApiError extends Error {
    /** The HTTP status code of the response, never `0`. */
    public readonly status: number;
    /** The SDK function name of the failed operation. */
    public readonly operationId: string;
    /** The HTTP method of the failed operation. */
    public readonly method: THttpMethod;
    /** The path template of the failed operation, such as `"/users/{id}"`. */
    public readonly path: string;
    /** The parsed error body, which is whatever the server sent. */
    public readonly body: unknown;

    /**
     * Creates the error.
     *
     * @param operation - The failed operation.
     * @param status - The HTTP status code.
     * @param body - The parsed error body.
     * @param includeBody - Whether the message shows the body.
     */
    public constructor(
        operation: IApiOperationRef,
        status: number,
        body: unknown,
        includeBody = false,
    ) {
        const { operationId, method, path } = operation;
        super(
            `${operationId} failed with ${String(status)}: ${method} ${path}${includeBody ? bodyLine(body) : ''}`,
        );
        this.name = 'ApiError';
        this.operationId = operationId;
        this.method = method;
        this.path = path;
        this.status = status;
        this.body = body;
    }
}
