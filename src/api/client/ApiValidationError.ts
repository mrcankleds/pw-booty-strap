import { listOf } from '../../lib/values/index.ts';
import type * as z from 'zod';
import type { THttpMethod } from '../types/index.ts';
import type { IApiOperationRef } from './ApiError.ts';

/**
 * The most issues that an {@link ApiValidationError} message lists.
 *
 * @internal
 */
const LISTED_ISSUES = 10;

/**
 * Whether an error is one that Zod threw.
 *
 * @remarks
 * Zod is an optional peer that only API users install, and `/pom` loads this file too, so the
 * check reads the error's shape instead of importing Zod's class.
 *
 * @param error - What was thrown.
 * @returns Whether it is a Zod error, from any installed copy of Zod 4.
 *
 * @internal
 */
export function isZodError(error: unknown): error is z.core.$ZodError {
    return (
        error instanceof Error &&
        '_zod' in error &&
        'issues' in error &&
        Array.isArray(error.issues)
    );
}

/**
 * Describes one issue without any received value.
 *
 * @remarks
 * Zod's messages name types and expectations, not values. The one exception is the message about
 * unrecognised keys, which quotes keys that were received, so it is replaced.
 *
 * @param issue - The issue.
 * @returns A line with the issue's path and message.
 */
function issueLine(issue: z.core.$ZodIssue): string {
    const path = issue.path.map(String).join('.') || '(root)';
    const message =
        issue.code === 'unrecognized_keys' ? 'Unrecognised keys (names left out)' : issue.message;
    return `  - ${path}: ${message}`;
}

/**
 * Builds the message of an {@link ApiValidationError}.
 *
 * @param operation - The operation.
 * @param status - The HTTP status, or `undefined` when the request was not sent.
 * @param issues - What did not match.
 * @returns The message.
 */
function describe(
    operation: IApiOperationRef,
    status: number | undefined,
    issues: readonly z.core.$ZodIssue[],
): string {
    const { operationId, method, path } = operation;
    const summary =
        status === undefined
            ? `${operationId} request was not sent, because it does not match the schema: ${method} ${path}`
            : `${operationId} returned ${String(status)} with a body that does not match its schema: ${method} ${path}`;
    const more = issues.length - LISTED_ISSUES;
    const advice =
        status === undefined
            ? 'Correct the parameters or the body of the call.'
            : 'Check the server against the schema, or run `pw-booty-strap generate-api` again.';
    return listOf(
        summary,
        ...issues.slice(0, LISTED_ISSUES).map(issueLine),
        more > 0 && `  - and ${String(more)} more`,
        advice,
    ).join('\n');
}

/**
 * Thrown by a typed API client when a request or a response body does not match the schema.
 *
 * @remarks
 * Without a `status`, the request failed validation and was never sent. With one, the server
 * answered successfully with a body that the schema does not allow. The message lists the path and
 * reason of each issue, never the received values.
 *
 * @example
 * ```ts
 * await expect(api.users.getUserById({ path: { id: 99 } })).rejects.toBeInstanceOf(
 *     ApiValidationError,
 * );
 * ```
 *
 * @public
 */
export class ApiValidationError extends Error {
    /** The SDK function name of the operation. */
    public readonly operationId: string;
    /** The HTTP method of the operation. */
    public readonly method: THttpMethod;
    /** The path template of the operation, such as `"/users/{id}"`. */
    public readonly path: string;
    /** The HTTP status of the response, or `undefined` when the request was not sent. */
    public readonly status: number | undefined;
    /** What did not match, as Zod reports it. */
    public readonly issues: readonly z.core.$ZodIssue[];

    /**
     * Creates the error.
     *
     * @param operation - The operation.
     * @param status - The HTTP status, or `undefined` when the request was not sent.
     * @param error - Zod's error. It is not kept as the `cause`, because its message quotes the names
     * of unknown keys and reporters print causes. Its issues are in {@link issues}.
     */
    public constructor(
        operation: IApiOperationRef,
        status: number | undefined,
        error: z.core.$ZodError,
    ) {
        super(describe(operation, status, error.issues));
        this.name = 'ApiValidationError';
        this.operationId = operation.operationId;
        this.method = operation.method;
        this.path = operation.path;
        this.status = status;
        this.issues = error.issues;
    }
}
