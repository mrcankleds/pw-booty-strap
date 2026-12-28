// Decides which tests an endpoint gets, and in which file each of them goes.

import type { ITestInput } from '../emit-data.ts';
import type { IEndpointModel } from '../endpoint-models.ts';
import { testsOfChanges } from './change-tests.ts';
import { changesNothing, changesWhatExists } from './changes.ts';
import { EndpointWriter, isDeclared } from './EndpointWriter.ts';
import { filterTests } from './filter-tests.ts';
import type { IGeneratedTest, TTestKind } from './generated-test.ts';
import { limitTest } from './limit-tests.ts';
import { permissionTests } from './permission-tests.ts';
import { anonymousTest, brokenTest, unknownTest } from './refused-tests.ts';
import { SpecFile } from './SpecFile.ts';
import { changeTest, createTest, listTest, readTest, removeTest } from './working-tests.ts';

/** The files of an endpoint, without their extension. */
type TTestFile = TTestKind | 'no-changes';

/** What the tests of each file are called in reports, after the endpoint. */
const GROUPS: Readonly<Record<TTestFile, string>> = {
    crud: 'CRUD tests',
    validation: 'validation tests',
    access: 'access tests',
    permissions: 'permission tests',
    'no-changes': 'tests that change nothing',
};

/**
 * Describes every test of an endpoint, method by method.
 *
 * @param writer - Writes for the endpoint.
 * @returns The tests.
 */
function testsOf(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { own, item, isSingle, names } = writer.model;
    const { ownNeed } = writer;
    const { delete: remove } = item;
    const changes = testsOfChanges(writer, (either, method, operation) => {
        const maker = either.model.names[method];
        const request = { operation, needs: isSingle ? ownNeed : ('item' as const), maker };
        return [
            ...changeTest(either, method),
            ...anonymousTest(either, request),
            ...limitTest(either, request, method),
            ...brokenTest(either, request, method),
            ...unknownTest(either, operation, maker),
        ];
    });
    const post = own.post && {
        operation: own.post,
        needs: ownNeed,
        maker: own.post.hasBody ? names.post : undefined,
    };
    return [
        ...createTest(writer),
        ...(post === undefined
            ? []
            : [
                  ...anonymousTest(writer, post),
                  ...limitTest(writer, post, 'post'),
                  ...brokenTest(writer, post, 'post'),
              ]),
        ...listTest(writer),
        ...(own.get === undefined
            ? []
            : anonymousTest(writer, { operation: own.get, needs: ownNeed })),
        ...readTest(writer),
        ...filterTests(writer),
        ...(item.get === undefined
            ? []
            : [
                  ...anonymousTest(writer, { operation: item.get, needs: 'item' }),
                  ...unknownTest(writer, item.get),
              ]),
        ...changes,
        ...(remove === undefined || remove.hasBody
            ? []
            : [
                  ...anonymousTest(writer, { operation: remove, needs: 'item' }),
                  // Many APIs answer that the item is gone, which it is.
                  ...([404, ...(writer.input.refusals.unknownId ?? [])].some((status) =>
                      isDeclared(remove, status),
                  )
                      ? unknownTest(writer, remove)
                      : []),
              ]),
        ...permissionTests(writer),
        ...removeTest(writer),
        ...untestedTests(writer.model),
    ];
}

/**
 * Describes the operations that cannot be tested, so that reports show them as skipped.
 *
 * @param model - The endpoint.
 * @returns One test for each.
 */
function untestedTests(model: IEndpointModel): readonly IGeneratedTest[] {
    return model.untested.map(({ operation, reason }) => ({
        kind: 'crud',
        operation,
        title: 'is not tested',
        tags: [],
        skip: reason,
        steps: { act: [], assert: [] },
    }));
}

/**
 * Chooses the file of a test.
 *
 * @remarks
 * Tests that change nothing have a file of their own, because the hook that creates a record for the
 * others would run for them too. Tests that change what was there before share one file, because two
 * files can run at the same time.
 *
 * @param model - The endpoint.
 * @param test - The test.
 * @returns The file.
 */
function fileOf(model: IEndpointModel, test: IGeneratedTest): TTestFile {
    if (changesNothing(model, test)) {
        return 'no-changes';
    }
    return changesWhatExists(model) ? 'crud' : test.kind;
}

/**
 * Renders the test files of an endpoint.
 *
 * @param input - The API.
 * @param model - The endpoint.
 * @returns The content of each file, by its name. A file without tests is left out.
 *
 * @internal
 */
export function emitSpecs(input: ITestInput, model: IEndpointModel): ReadonlyMap<string, string> {
    const writer = new EndpointWriter(input, model);
    const files = new Map<TTestFile, IGeneratedTest[]>();
    const wanted = testsOf(writer).filter(
        ({ setting }) => setting === undefined || input.writes(setting),
    );
    for (const test of wanted) {
        const file = fileOf(model, test);
        files.set(file, [...(files.get(file) ?? []), test]);
    }
    return new Map(
        [...files].map(([file, tests]) => [
            `${file}.spec.ts`,
            new SpecFile(writer, tests).render(GROUPS[file]),
        ]),
    );
}
