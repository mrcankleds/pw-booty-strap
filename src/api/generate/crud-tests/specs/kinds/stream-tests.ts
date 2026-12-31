// The tests of operations that answer with a stream.

import { listOf } from '../../../../../lib/values/index.ts';
import { mergedSchema } from '../../../analyse/schemas.ts';
import type { IStreamedOperation } from '../../endpoint-models.ts';
import type { EndpointWriter, IGeneratedTest } from '../writer/index.ts';
import { anonymousTest, identifierOf } from './refused-tests.ts';

/**
 * Describes the tests of each stream of an endpoint.
 *
 * @param writer - Writes for the endpoint.
 * @returns The tests.
 *
 * @internal
 */
export function streamTests(writer: EndpointWriter): readonly IGeneratedTest[] {
    return writer.model.streams.flatMap((streamed) => {
        const { operation, isItem } = streamed;
        const needs = isItem ? ('item' as const) : writer.ownNeed;
        const maker = operation.hasBody ? writer.model.names.post : undefined;
        const request = { operation, needs, maker };
        return listOf(
            openTest(writer, streamed, identifierOf(writer, request)),
            // One that can answer with JSON as well has this test already.
            operation.stream?.isOnly === true && anonymousTest(writer, request),
        );
    });
}

/**
 * Describes the test that a stream works.
 *
 * @remarks
 * The answer to a `POST` comes at once, so its first item is read and checked against the schema. A
 * `GET` can be a feed in which nothing happens for hours, so that test only opens it.
 *
 * @param writer - Writes for the endpoint.
 * @param streamed - The operation.
 * @param id - The variable with the identifier that it needs.
 * @returns The test.
 */
function openTest(
    writer: EndpointWriter,
    streamed: IStreamedOperation,
    id: string | undefined,
): IGeneratedTest {
    const { operation, isItem } = streamed;
    const answers = operation.method === 'POST';
    const body = operation.hasBody ? 'body' : undefined;
    const call = writer.call(operation, '.stream', { id, body });
    return {
        kind: 'crud',
        operation,
        title: answers ? 'streams its answer' : 'opens a stream',
        tags: [],
        needs: isItem ? 'item' : writer.ownNeed,
        steps: {
            arrange: body === undefined ? [] : [`const body = ${bodyCode(writer, operation)};`],
            act: answers
                ? [`const items = await ${call}.take(1);`]
                : [
                      '// Nothing may happen in it for hours, so this waits for no item.',
                      `const items = await ${call}.take(0);`,
                  ],
            assert: [`expect(items).toHaveLength(${answers ? '1' : '0'});`],
        },
    };
}

/**
 * Writes the body that makes an API stream. Many of them do so only when a field called `stream` says
 * it.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation.
 * @returns The body as source text.
 */
function bodyCode(writer: EndpointWriter, operation: IStreamedOperation['operation']): string {
    const { document } = writer.input;
    const field = mergedSchema(document, operation.shape.body?.schema)?.properties.get('stream');
    const isSwitch = mergedSchema(document, field)?.types[0] === 'boolean';
    const made = `await ${writer.model.names.post}({ api })`;
    return isSwitch ? `{ ...(${made}), stream: true }` : made;
}
