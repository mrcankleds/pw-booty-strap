import type { IGraphqlAnswer, IGraphqlErrorDetails, IGraphqlSchema } from '../../types/index.ts';
import { ApiError } from '../ApiError.ts';

/**
 * Writes one error on a line of its own.
 *
 * @param error - The error.
 * @returns The line.
 */
function errorLine(error: IGraphqlErrorDetails): string {
    const { code, message, path } = error;
    const place = path.length === 0 ? '' : ` at ${path.join('.')}`;
    return `\n- ${message}${code === undefined ? '' : ` (${code})`}${place}`;
}

/**
 * Says what went wrong with a call.
 *
 * @param label - The call, such as `query orders`.
 * @param answer - The answer.
 * @param includeMessages - Whether to show what the API says.
 * @returns The message.
 */
function messageOf(label: string, answer: IGraphqlAnswer, includeMessages: boolean): string {
    const { errors, status } = answer;
    if (errors.length === 0) {
        return `${label} failed with ${String(status)}: the answer has neither data nor errors, so check that the base URL is the address of a GraphQL API.`;
    }
    const codes = [...new Set(errors.map(({ code }) => code ?? 'no code'))].join(', ');
    const count = errors.length === 1 ? 'an error' : `${String(errors.length)} errors`;
    const details = includeMessages
        ? errors.map(errorLine).join('')
        : ' The `errors` of this error say more. To see them here, set `includeErrorBody: true`.';
    return `${label} answered with ${count} (${codes}).${details}`;
}

/**
 * Thrown by a typed GraphQL call when the answer has an error. The HTTP status is often `200` then too.
 *
 * @remarks
 * It is an {@link ApiError}, whose `operationId` is the name of the query or mutation. The message gives
 * the codes of the errors. It leaves out what the API says about them, which can quote the values that
 * were sent, unless `includeErrorBody` is `true`.
 *
 * @example
 * ```ts
 * const refused = api.reviews.mutation.deleteReview({ id: '1' });
 * await expect(refused).rejects.toMatchObject({ errors: [{ code: 'FORBIDDEN' }] });
 * ```
 *
 * @public
 */
export class GraphqlError extends ApiError {
    /** What went wrong, as the API says it. */
    public readonly errors: readonly IGraphqlErrorDetails[];
    /** The data that came with the errors, if any. */
    public readonly data: IGraphqlAnswer['data'];

    /**
     * Creates the error.
     *
     * @param kind - Whether it was a query or a mutation.
     * @param field - Its name.
     * @param answer - The answer.
     * @param includeMessages - Whether the message shows what the API says.
     */
    public constructor(
        kind: keyof IGraphqlSchema,
        field: string,
        answer: IGraphqlAnswer,
        includeMessages = false,
    ) {
        const { data, errors, status } = answer;
        super({ operationId: field, method: 'POST', path: '/' }, status, { data, errors });
        this.name = 'GraphqlError';
        this.message = messageOf(`${kind} ${field}`, answer, includeMessages);
        this.errors = errors;
        this.data = data;
    }
}
