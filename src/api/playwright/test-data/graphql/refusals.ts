// Reads from the answer of a GraphQL API whether it refused something. The status alone does not tell.

import type { IGraphqlAnswer } from '../../../types/index.ts';

/** The codes of errors that keep somebody out, such as `FORBIDDEN` and `UNAUTHENTICATED`. */
const NO_ACCESS = /AUTH|FORBIDDEN|DENIED|PERMISSION|ACCESS/iu;

/** The codes of errors about what was asked for, such as `BAD_USER_INPUT`. */
const INVALID = /VALIDATION|BAD_USER_INPUT|INVALID|PARSE/iu;

/**
 * Whether an API kept somebody out.
 *
 * @remarks
 * It did with a `401` or `403`, or with an error whose code says so. Servers that send no codes at all
 * did when they started to answer and one field failed: a query that is wrong is refused before that, so
 * it cannot pass for a missing permission.
 *
 * @param answer - The answer.
 * @returns `true` when it was refused.
 *
 * @internal
 */
export function keptOut(answer: IGraphqlAnswer): boolean {
    const { status, data, errors } = answer;
    return (
        status === 401 ||
        status === 403 ||
        errors.some(({ code }) => code !== undefined && NO_ACCESS.test(code)) ||
        (data !== undefined && errors.length > 0 && errors.every(({ code }) => code === undefined))
    );
}

/**
 * Whether an API refused what was asked for, before it ran anything.
 *
 * @param answer - The answer.
 * @returns `true` for errors without data, a `400`, or an error whose code says so.
 *
 * @internal
 */
export function wasInvalid(answer: IGraphqlAnswer): boolean {
    const { status, data, errors } = answer;
    return (
        status === 400 ||
        (data === undefined && errors.length > 0 && status !== 401 && status !== 403) ||
        errors.some(({ code }) => code !== undefined && INVALID.test(code))
    );
}

/**
 * Lists what went wrong, without the messages, which can quote values.
 *
 * @param answer - The answer.
 * @returns The code of each error, or its status when there is neither data nor an error.
 *
 * @internal
 */
export function problemsIn(answer: IGraphqlAnswer): readonly string[] {
    const { status, data, errors } = answer;
    return errors.length === 0 && (data === undefined || data === null)
        ? [`status ${String(status)}`]
        : errors.map(({ code }) => code ?? 'an error without a code');
}
