// The tests of `PUT` and `PATCH`. Most are the same for both, so that one loop can run them.

import type { TBodyMethod } from '../emit-data.ts';
import type { ITestedOperation } from '../endpoint-models.ts';
import type { EndpointWriter } from './EndpointWriter.ts';
import type { IGeneratedTest } from './generated-test.ts';

/** The methods that change what is there, in the order of their tests. */
const CHANGES = ['put', 'patch'] as const satisfies readonly TBodyMethod[];

/** One of those methods. */
type TChange = (typeof CHANGES)[number];

/**
 * Describes the tests of one method.
 *
 * @param writer - Writes for the endpoint, or for a loop over both methods.
 * @param method - The method.
 * @param operation - Its operation.
 * @returns The tests. Their number and order must not depend on the writer.
 */
type TDescribeTests = (
    writer: EndpointWriter,
    method: TChange,
    operation: ITestedOperation,
) => readonly IGeneratedTest[];

/** One test, written in both ways. */
interface IWrittenTest {
    /** As it is on its own. */
    readonly alone: IGeneratedTest;
    /** As it is in a loop over both methods. */
    readonly inLoop: IGeneratedTest;
}

/**
 * Describes the tests of every change that an endpoint takes.
 *
 * @param writer - Writes for the endpoint.
 * @param testsFor - Describes the tests of one method.
 * @returns The tests. One that is the same for `PUT` and `PATCH` is there once, with a `twin`.
 *
 * @internal
 */
export function testsOfChanges(
    writer: EndpointWriter,
    testsFor: TDescribeTests,
): readonly IGeneratedTest[] {
    const { isSingle, own, item } = writer.model;
    const operations = isSingle ? own : item;
    const [first = [], second = []] = CHANGES.flatMap((method) => {
        const operation = operations[method];
        return operation?.hasBody === true
            ? [writtenTests(writer, (either) => testsFor(either, method, operation))]
            : [];
    });
    const twins = new Map(second.map((test) => [comparable(test.inLoop), test]));
    const shared = new Set(
        first.map(({ inLoop }) => comparable(inLoop)).filter((text) => twins.has(text)),
    );
    const isAlone = ({ inLoop }: IWrittenTest): boolean => !shared.has(comparable(inLoop));
    return [
        ...first.filter(isAlone).map(({ alone }) => alone),
        ...first.flatMap(({ inLoop }) => {
            const twin = twins.get(comparable(inLoop))?.inLoop;
            return twin === undefined ? [] : [{ ...inLoop, twin }];
        }),
        ...second.filter(isAlone).map(({ alone }) => alone),
    ];
}

/**
 * Writes the tests of one method in both ways.
 *
 * @param writer - Writes for the endpoint.
 * @param testsFor - Describes the tests.
 * @returns The tests.
 */
function writtenTests(
    writer: EndpointWriter,
    testsFor: (writer: EndpointWriter) => readonly IGeneratedTest[],
): readonly IWrittenTest[] {
    const inLoop = testsFor(writer.forEither());
    return testsFor(writer).map((alone, index) => ({ alone, inLoop: inLoop[index] ?? alone }));
}

/**
 * Writes down everything about a test that has to be the same for a loop to run it. The rows that it
 * runs through may differ, as the loop can have those of each method.
 *
 * @param test - The test, written for a loop.
 * @returns The text to compare.
 */
function comparable(test: IGeneratedTest): string {
    return JSON.stringify(test, (key, value: unknown) =>
        key === 'operation' || key === 'tables' ? undefined : value,
    );
}
