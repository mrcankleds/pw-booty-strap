// Renders one test file of an endpoint.

import {
    METHOD_TAGS,
    type IGeneratedTest,
    type ITestPeople,
    type ITestRows,
} from './generated-test.ts';
import { testFileHeader, valueNames } from '../../emit-data.ts';
import { routeOf } from '../../endpoint-models.ts';
import { quote } from '../../../../../generate/index.ts';
import type { TTagPath } from '../../../../../tags.ts';
import { changesNothing, changesWhatExists, guard, putBack } from './changes.ts';
import { EITHER, type EndpointWriter } from './EndpointWriter.ts';
import { FileTables } from './FileTables.ts';

/** Where one level of a block starts. */
const INDENT = '    ';

/** How a test runs once for each of something. */
interface ILoop {
    /** What the `for` statement goes through, such as `person of DATA.allowed('/orders', 'post')`. */
    readonly each: string;
    /** What the title says of each, as part of a template literal. */
    readonly name: string;
    /** The fixtures that the test needs besides `api`. */
    readonly fixtures: readonly string[];
}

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
 * Writes one test file: its imports and tables, what its tests share, and the tests.
 *
 * @internal
 */
export class SpecFile {
    /** Writes for the endpoint. */
    readonly #writer: EndpointWriter;
    /** The tests, with the one that deletes the shared record at the end. */
    readonly #tests: readonly IGeneratedTest[];
    /** The tables that the tests run through. */
    readonly #tables: FileTables;
    /** The tags that every test has, besides the one of its method. */
    readonly #commonTags: readonly TTagPath[];

    /**
     * Creates a file.
     *
     * @param writer - Writes for the endpoint.
     * @param tests - The tests of the file, at least one.
     */
    public constructor(writer: EndpointWriter, tests: readonly IGeneratedTest[]) {
        this.#writer = writer;
        this.#tests = [
            ...tests.filter(({ isLast }) => isLast !== true),
            ...tests.filter(({ isLast }) => isLast === true),
        ];
        this.#tables = new FileTables(this.#tests);
        const [first = [], ...others] = tests.map((test) => this.#tagsOf(test));
        this.#commonTags = first.filter((tag) => others.every((tags) => tags.includes(tag)));
    }

    /**
     * Renders the file.
     *
     * @param group - What its tests are called in reports, after the endpoint.
     * @returns The file content.
     */
    public render(group: string): string {
        const { input, model } = this.#writer;
        const name = quote(`${model.path} ${group}`.replaceAll(/\s/gu, ' '));
        const tags = [quote(model.path), ...this.#commonTags.map((tag) => `TAGS.${tag}`)];
        const code = [
            ...this.#tables.lines(),
            `test.describe(${name}, { tag: DATA.tags(${tags.join(', ')}) }, () => {`,
            ...indented([
                'test.beforeEach(() => {',
                `${INDENT}DATA.skipListed();`,
                '});',
                '',
                ...this.#sharedLines(),
                ...this.#testBlocks(),
            ]).slice(0, -1),
            '});',
            '',
        ];
        return [...testFileHeader(input), ...this.#imports(code.join('\n')), '', ...code].join(
            '\n',
        );
    }

    /**
     * Writes the imports of what the code uses.
     *
     * @param code - The rest of the file.
     * @returns The lines.
     */
    #imports(code: string): readonly string[] {
        const { input, model } = this.#writer;
        const { put, patch } = model.names;
        // What the tests call, or hand to a function.
        const used = new Set([...code.matchAll(/\w+(?=[()])/gu)].map(([name]) => name));
        if (this.#tests.some(({ twin }) => twin !== undefined)) {
            used.add(put).add(patch);
        }
        const values = valueNames(model).filter((name) => used.has(name));
        const helpers = ['pick', 'textOfLength', 'uniqueText'].filter((name) => used.has(name));
        return [
            ...(code.includes('TAGS.') ? ["import { TAGS } from 'pw-booty-strap';"] : []),
            ...(helpers.length === 0
                ? []
                : [`import { ${helpers.join(', ')} } from 'pw-booty-strap/api';`]),
            `import { ${used.has('expect') ? 'expect, ' : ''}test } from ${quote(input.imports.registry)};`,
            "import { DATA } from '../data.js';",
            ...(values.length === 0 ? [] : [`import { ${values.join(', ')} } from './data.js';`]),
        ];
    }

    /**
     * Writes what makes the tests of the file run in turn, on something that they share.
     *
     * @returns The lines, or none when they share nothing.
     */
    #sharedLines(): readonly string[] {
        const { model, shared } = this.#writer;
        const makers = { parent: model.names.parent, item: model.names.create };
        const needed = (['parent', 'item'] as const).filter((need) =>
            this.#tests.some(({ needs }) => needs === need),
        );
        const changes = this.#tests.some((test) => !changesNothing(model, test));
        const restores = changes ? putBack(this.#writer) : [];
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
     * Writes the tests in their order. Those that are the same for `PUT` and `PATCH` share one loop,
     * where the first of them belongs.
     *
     * @returns The lines, with an empty one after each test.
     */
    #testBlocks(): readonly string[] {
        const inLoop = this.#tests.filter(({ twin }) => twin !== undefined);
        return this.#tests.flatMap((test) => {
            if (test.twin === undefined) {
                return this.#testLines(test);
            }
            return test === inLoop[0] ? this.#changeLoop(inLoop) : [];
        });
    }

    /**
     * Writes the loop that runs tests for `PUT` and for `PATCH`.
     *
     * @param tests - The tests of `PUT`, each with its twin.
     * @returns The lines, with an empty one at the end.
     */
    #changeLoop(tests: readonly IGeneratedTest[]): readonly string[] {
        const { put, patch } = this.#writer.model.names;
        // Rows that only one of the two methods has to accept or refuse.
        const differing = tests.flatMap(({ title, twin }) => {
            const [own, other] = [title, twin?.title].map((each) => this.#rowsOf(each));
            return own === undefined || other === undefined || own.value === other.value
                ? []
                : [{ variable: own.variable, put: own.value, patch: other.value }];
        });
        const variables = [EITHER.method, EITHER.maker, ...differing.map((row) => row.variable)];
        const entry = (method: 'patch' | 'put', maker: string): string => {
            const values = [
                `${EITHER.method}: ${quote(method)}`,
                `${EITHER.maker}: ${maker}`,
                ...differing.map((row) => `${row.variable}: ${row[method]}`),
            ];
            return `${INDENT}{ ${values.join(', ')} },`;
        };
        return [
            `for (const { ${variables.join(', ')} } of [`,
            entry('put', put),
            entry('patch', patch),
            '] as const) {',
            ...indented(tests.flatMap((test) => this.#testLines(test))).slice(0, -1),
            '}',
            '',
        ];
    }

    /**
     * Finds the rows that a test runs through.
     *
     * @param title - The title of the test.
     * @returns The rows as source text and the variable for them, or `undefined` for a test without.
     */
    #rowsOf(
        title: IGeneratedTest['title'] | undefined,
    ): { readonly variable: string; readonly value: string } | undefined {
        return typeof title === 'object' && 'tables' in title
            ? { variable: title.variable, value: this.#tables.valueOf(title.tables) }
            : undefined;
    }

    /**
     * Writes one test, or the loop that runs it for each row or person.
     *
     * @param test - The test.
     * @returns The lines, with an empty one at the end.
     */
    #testLines(test: IGeneratedTest): readonly string[] {
        const { operation, title, skip, twin } = test;
        const route =
            twin === undefined
                ? inTemplate(routeOf(operation))
                : `\${${EITHER.method}.toUpperCase()} ${inTemplate(operation.path)}`;
        const details = this.#detailsOf(test);
        if (typeof title === 'string') {
            const name =
                twin === undefined
                    ? quote(`${routeOf(operation)} ${title}`.replaceAll(/\s/gu, ' '))
                    : `\`${route} ${inTemplate(title)}\``;
            return skip === undefined
                ? this.#testBlock(name, details, test, [])
                : [
                      `test(${name}, ${details}() => {`,
                      `${INDENT}test.skip(true, ${quote(skip)});`,
                      '});',
                      '',
                  ];
        }
        const { each, name, fixtures } = this.#loopOf(title, twin?.title);
        const full = `\`${route} ${name} ${title.outcome}\``;
        return [
            `for (const ${each}) {`,
            ...indented(this.#testBlock(full, details, test, fixtures)).slice(0, -1),
            '}',
            '',
        ];
    }

    /**
     * Says how a test runs once for each of something.
     *
     * @param title - The rows or people of the test.
     * @param twin - Those of the same test of `PATCH`, when one loop runs both.
     * @returns The loop.
     */
    #loopOf(title: ITestPeople | ITestRows, twin: IGeneratedTest['title'] | undefined): ILoop {
        if ('who' in title) {
            return {
                each: `person of DATA.${title.who}(${title.args.join(', ')})`,
                name: `as \${person.title}`,
                fixtures: ['apiAs'],
            };
        }
        const own = this.#tables.valueOf(title.tables);
        const other = this.#rowsOf(twin)?.value ?? own;
        return {
            each: `[name, change] of Object.entries(${own === other ? own : title.variable})`,
            name: `\${name}`,
            fixtures: [],
        };
    }

    /**
     * Writes a test with its steps.
     *
     * @param name - The title, as source text.
     * @param details - What {@link SpecFile.#detailsOf} gives.
     * @param test - The test.
     * @param fixtures - The fixtures that it needs besides `api`.
     * @returns The lines, with an empty one at the end.
     */
    #testBlock(
        name: string,
        details: string,
        test: IGeneratedTest,
        fixtures: readonly string[],
    ): readonly string[] {
        const { operation, needs, steps } = test;
        const { arrange = [], act, assert } = steps;
        const writer = this.#writer;
        const isForPeople = fixtures.includes('apiAs');
        const calls = [...arrange, ...act, ...assert].join('\n');
        const { client } = writer.model.names;
        const body = [
            ...guard(writer, operation),
            ...(calls.includes(`${client}.`) || calls.includes(`${client}[`)
                ? [writer.open()]
                : []),
            ...(isForPeople ? [writer.open('theirs', 'apiAs(person.name)')] : []),
            ...writer.take(needs, operation),
            ...arrange,
            '',
            ...act,
            '',
            ...assert,
        ];
        // Somebody else's request may need nothing from the test's own identity.
        const isOwn = !isForPeople || /\bapi\b/u.test(body.join('\n'));
        const all = [...(isOwn ? ['api'] : []), ...fixtures].join(', ');
        return [`test(${name}, ${details}async ({ ${all} }) => {`, ...indented(body), '});', ''];
    }

    /**
     * Writes the details of a test: the tags that not every test of the file has.
     *
     * @param test - The test.
     * @returns The details with a comma after them, or nothing when it has no tags of its own.
     */
    #detailsOf(test: IGeneratedTest): string {
        const method = METHOD_TAGS[test.operation.method];
        const names = [
            ...(method === undefined ? [] : [method]),
            ...this.#tagsOf(test).filter((tag) => !this.#commonTags.includes(tag)),
        ].map((tag) => `TAGS.${tag}`);
        const [only] = names;
        if (only === undefined) {
            return '';
        }
        return `{ tag: ${names.length === 1 ? only : `[${names.join(', ')}]`} }, `;
    }

    /**
     * Lists the tags of a test, besides the one of its method.
     *
     * @param test - The test.
     * @returns The tags.
     */
    #tagsOf(test: IGeneratedTest): readonly TTagPath[] {
        return changesNothing(this.#writer.model, test)
            ? [...test.tags, 'run.noChanges']
            : test.tags;
    }
}
