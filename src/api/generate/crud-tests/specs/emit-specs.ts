// Renders the test files of one endpoint: a file for each thing that its tests check.

import { testFileHeader, valueNames, type ITestInput } from '../emit-data.ts';
import { routeOf, type IEndpointModel } from '../endpoint-models.ts';
import { quote } from '../../../../generate/index.ts';
import type { TTagPath } from '../../../../tags.ts';
import { changesNothing, changesWhatExists, guard, putBack } from './changes.ts';
import { EndpointWriter, isDeclared } from './EndpointWriter.ts';
import { filterTests } from './filter-tests.ts';
import {
    METHOD_TAGS,
    type IGeneratedTest,
    type ITestTable,
    type TTestKind,
} from './generated-test.ts';
import { limitTest } from './limit-tests.ts';
import { permissionTests } from './permission-tests.ts';
import { anonymousTest, brokenTest, unknownTest } from './refused-tests.ts';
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

/** Where one level of a block starts. */
const INDENT = '    ';

/**
 * Moves lines into a block.
 *
 * @param lines - The lines.
 * @returns The lines, indented by one level.
 */
function indented(lines: readonly string[]): readonly string[] {
    return lines.map((line) => (line === '' ? '' : `${INDENT}${line}`));
}

/**
 * Writes text inside a template literal.
 *
 * @param text - The text.
 * @returns The text with its special characters escaped.
 */
function inTemplate(text: string): string {
    return text.replaceAll(/[\\`]|\$\{/gu, String.raw`\$&`).replaceAll(/\s/gu, ' ');
}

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
    const changes = (['put', 'patch'] as const).flatMap((method) => {
        const operation = (isSingle ? own : item)[method];
        if (operation?.hasBody !== true) {
            return [];
        }
        const maker = names[method];
        const request = { operation, needs: isSingle ? ownNeed : ('item' as const), maker };
        return [
            ...changeTest(writer, method),
            ...anonymousTest(writer, request),
            ...limitTest(writer, request, method),
            ...brokenTest(writer, request, method),
            ...unknownTest(writer, operation, maker),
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
 * Writes the details that tag a test.
 *
 * @param model - The endpoint.
 * @param test - The test.
 * @returns The details, as source text.
 */
function tagsOf(model: IEndpointModel, test: IGeneratedTest): string {
    const method = METHOD_TAGS[test.operation.method];
    const names: readonly TTagPath[] = [
        ...(method === undefined ? [] : [method]),
        ...test.tags,
        ...(changesNothing(model, test) ? (['run.noChanges'] as const) : []),
    ];
    const args = [quote(model.path), ...names.map((name) => `TAGS.${name}`)];
    return `{ tag: DATA.tags(${args.join(', ')}) }`;
}

/**
 * Renders one test, or the loop that runs it for each row of its table.
 *
 * @param writer - Writes for the endpoint.
 * @param test - The test.
 * @returns The lines, with an empty one at the end.
 */
function testLines(writer: EndpointWriter, test: IGeneratedTest): readonly string[] {
    const { operation, title, steps, needs } = test;
    const { arrange = [], act, assert } = steps;
    const isForPeople = typeof title === 'object' && 'who' in title;
    const calls = [...arrange, ...act, ...assert].join('\n');
    const body = indented([
        ...guard(writer, operation),
        ...(calls.includes(`${writer.model.names.client}.`) ? [writer.open()] : []),
        ...(isForPeople ? [writer.open('theirs', 'apiAs(person.name)')] : []),
        ...writer.take(needs, operation),
        ...arrange,
        '',
        ...act,
        '',
        ...assert,
    ]);
    const tags = tagsOf(writer.model, test);
    const route = routeOf(operation);
    if (typeof title === 'string') {
        const name = `${route} ${title}`.replaceAll(/\s/gu, ' ');
        if (test.skip !== undefined) {
            const skipped = `${INDENT}test.skip(true, ${quote(test.skip)});`;
            return [`test(${quote(name)}, ${tags}, () => {`, skipped, '});', ''];
        }
        return [`test(${quote(name)}, ${tags}, async ({ api }) => {`, ...body, '});', ''];
    }
    // Somebody else's request may need nothing from the test's own identity.
    const own = /\bapi\b/u.test(body.join('\n')) ? 'api, ' : '';
    const { each, prefix, name, fixtures } =
        'who' in title
            ? {
                  each: `person of DATA.${title.who}(${title.args.map(quote).join(', ')})`,
                  prefix: 'as ',
                  name: 'person.title',
                  fixtures: `${own}apiAs`,
              }
            : {
                  each: `[name, change] of Object.entries(${title.name})`,
                  prefix: '',
                  name: 'name',
                  fixtures: 'api',
              };
    return [
        `for (const ${each}) {`,
        ...indented([
            `test(\`${inTemplate(route)} ${prefix}\${${name}} ${title.outcome}\`, ${tags}, async ({ ${fixtures} }) => {`,
            ...body,
            '});',
        ]),
        '}',
        '',
    ];
}

/**
 * Renders a table that a test runs through.
 *
 * @param table - The table.
 * @returns The lines, with an empty one at the end.
 */
function tableLines(table: ITestTable): readonly string[] {
    return [
        `/** ${table.comment} */`,
        `const ${table.name} = {`,
        ...[...table.rows].map(([name, change]) => `${INDENT}${quote(name)}: ${change},`),
        '};',
        '',
    ];
}

/**
 * Renders what makes the tests of a file run in turn, on something that they share.
 *
 * @param writer - Writes for the endpoint.
 * @param tests - The tests of the file.
 * @returns The lines, or none when they share nothing.
 */
function sharedLines(writer: EndpointWriter, tests: readonly IGeneratedTest[]): readonly string[] {
    const { model, shared } = writer;
    const makers = { parent: model.names.parent, item: model.names.create };
    const needed = (['parent', 'item'] as const).filter((need) =>
        tests.some(({ needs }) => needs === need),
    );
    const changes = tests.some((test) => !changesNothing(model, test));
    const restores = changes ? putBack(writer) : [];
    if (needed.length === 0 && !(changes && changesWhatExists(model))) {
        return [];
    }
    return [
        '// The tests run in turn. After one fails, the rest start again with these hooks.',
        "test.describe.configure({ mode: 'default' });",
        '',
        ...needed.map((need) => `const ${shared[need]} = DATA.shared(${makers[need]});`),
        ...(needed.length === 0
            ? []
            : [
                  'test.beforeAll(async ({ api }) => {',
                  ...needed.map((need) => `${INDENT}await ${shared[need]}.create({ api });`),
                  '});',
                  '',
              ]),
        ...restores,
    ];
}

/**
 * Gives the tests of `POST` and `PUT` one table when they would refuse the same changes.
 *
 * @param tests - The tests of a file.
 * @returns The tests, with the same title table for both when their rows are the same.
 */
function sharingTables(tests: readonly IGeneratedTest[]): readonly IGeneratedTest[] {
    const names = ['BROKEN_BY_POST', 'BROKEN_BY_PUT'];
    const [post, put] = names.map((name) =>
        tests
            .map(({ title }) => title)
            .filter((title) => typeof title === 'object' && 'rows' in title)
            .find((title) => title.name === name),
    );
    if (
        post === undefined ||
        put === undefined ||
        JSON.stringify([...post.rows]) !== JSON.stringify([...put.rows])
    ) {
        return tests;
    }
    const shared: ITestTable = {
        ...post,
        name: 'BROKEN_BY_POST_AND_PUT',
        comment: 'Changes to the body of POST and PUT that each break one rule of the schema.',
    };
    return tests.map((test) =>
        test.title === post || test.title === put ? { ...test, title: shared } : test,
    );
}

/**
 * Renders one test file.
 *
 * @param writer - Writes for the endpoint.
 * @param file - Which file.
 * @param tests - Its tests.
 * @returns The file content.
 */
function renderFile(
    writer: EndpointWriter,
    file: TTestFile,
    tests: readonly IGeneratedTest[],
): string {
    const { input, model } = writer;
    const ordered = sharingTables([
        ...tests.filter(({ isLast }) => isLast !== true),
        ...tests.filter(({ isLast }) => isLast === true),
    ]);
    const titles = new Set(ordered.map(({ title }) => title));
    const tables = [...titles].flatMap((title) =>
        typeof title === 'object' && 'rows' in title ? tableLines(title) : [],
    );
    const block = [
        'test.beforeEach(() => {',
        `${INDENT}DATA.skipListed();`,
        '});',
        '',
        ...sharedLines(writer, ordered),
        ...ordered.flatMap((test) => testLines(writer, test)),
    ].slice(0, -1);
    // What the tests call, or hand to a function.
    const used = new Set(
        [...[...tables, ...block].join('\n').matchAll(/\w+(?=[()])/gu)].map(([name]) => name),
    );
    const values = valueNames(model).filter((name) => used.has(name));
    const helpers = ['pick', 'textOfLength', 'uniqueText'].filter((name) => used.has(name));
    return [
        ...testFileHeader(input),
        "import { TAGS } from 'pw-booty-strap';",
        ...(helpers.length === 0
            ? []
            : [`import { ${helpers.join(', ')} } from 'pw-booty-strap/api';`]),
        `import { ${used.has('expect') ? 'expect, ' : ''}test } from ${quote(input.imports.registry)};`,
        "import { DATA } from '../data.js';",
        ...(values.length === 0 ? [] : [`import { ${values.join(', ')} } from './data.js';`]),
        '',
        ...tables,
        `test.describe(${quote(`${model.path} ${GROUPS[file]}`.replaceAll(/\s/gu, ' '))}, () => {`,
        ...indented(block),
        '});',
        '',
    ].join('\n');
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
        [...files].map(([file, tests]) => [`${file}.spec.ts`, renderFile(writer, file, tests)]),
    );
}
