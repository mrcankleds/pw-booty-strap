// The tests of values at a limit of the schema, which an endpoint has to accept.

import { limitFields } from '../../analyse/values/index.ts';
import { fieldsSchema, type TBodyMethod } from '../emit-data.ts';
import { identifierField } from '../endpoint-models.ts';
import { keyOf } from '../../../../generate/index.ts';
import { picked, wrapped, type EndpointWriter } from './EndpointWriter.ts';
import type { IGeneratedTest } from './generated-test.ts';
import { identifierOf, type IRequest } from './refused-tests.ts';
import { requestBody } from './working-tests.ts';

/**
 * Describes the test that sends each value at a limit, and looks for it in what comes back.
 *
 * @param writer - Writes for the endpoint.
 * @param request - The request.
 * @param method - Its method.
 * @returns The test, or none when the schema has no limits.
 *
 * @internal
 */
export function limitTest(
    writer: EndpointWriter,
    request: IRequest,
    method: TBodyMethod,
): readonly IGeneratedTest[] {
    const { operation, needs, maker } = request;
    const { document } = writer.input;
    const schema = fieldsSchema(operation);
    const own = identifierField(document, writer.model, schema);
    const limits = limitFields({ document, variant: 0 }, schema).filter(
        ({ field }) => field !== own,
    );
    if (maker === undefined || limits.length === 0) {
        return [];
    }
    const id = identifierOf(writer, request);
    return [
        {
            kind: 'validation',
            setting: 'limits',
            operation,
            title: {
                name: `ACCEPTED_BY_${method.toUpperCase()}`,
                comment: `Values at a limit of the schema, which ${operation.method} has to accept.`,
                rows: new Map(
                    limits.map(({ limit, field, code }) => [limit, `{ ${keyOf(field)}: ${code} }`]),
                ),
                outcome: 'is accepted',
            },
            tags: ['check.validation'],
            needs,
            steps: {
                arrange: [`const body = ${requestBody(writer, operation, method, 'change')};`],
                act: [
                    `const answer = await ${writer.call(operation, '.raw', { id, body: 'body' })};`,
                ],
                assert: [
                    'DATA.skipIfTaken(answer.status);',
                    writer.expectSuccess(operation, 'answer.status'),
                    ...comesBack(
                        writer,
                        request,
                        method,
                        new Set(limits.map(({ field }) => field)),
                    ),
                ],
            },
        },
    ];
}

/**
 * Writes the check that a value comes back as it was sent: by reading the item again after a change,
 * and otherwise in the answer.
 *
 * @param writer - Writes for the endpoint.
 * @param request - The request.
 * @param method - Its method.
 * @param changed - The fields that are taken to a limit.
 * @returns The statement, or none when the API does not give those fields back.
 */
function comesBack(
    writer: EndpointWriter,
    request: IRequest,
    method: TBodyMethod,
    changed: ReadonlySet<string>,
): readonly string[] {
    const { operation } = request;
    const { isSingle, own, item } = writer.model;
    const get = method === 'post' ? undefined : (isSingle ? own : item).get;
    const comparison = writer.comparison(method, (get ?? operation).shape.response);
    const { fields, wrapper, sentIn } = comparison;
    // A change to an item in a wrapper replaces all of it.
    const names = sentIn === undefined ? fields.filter((field) => changed.has(field)) : fields;
    if (names.length === 0) {
        return [];
    }
    const found =
        get === undefined
            ? 'answer.body'
            : `await ${writer.call(get, '', { id: identifierOf(writer, request) })}`;
    const sent =
        sentIn === undefined
            ? wrapped(picked('change', names), wrapper)
            : writer.expected(comparison, 'body');
    return [`expect(${found}).toMatchObject(${sent});`];
}
