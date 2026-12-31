// The tests that a query parameter of a list leaves out the records that do not match.

import { listOf } from '../../../../../lib/values/index.ts';
import { parameterNames } from '../../../../path-pattern.ts';
import { accepts, allowedValues, mergedSchema } from '../../../analyse/schemas.ts';
import type { IParameterShape } from '../../../analyse/operations/index.ts';
import { isUnsteady, itemIn } from '../../comparable-fields.ts';
import { optionsName } from '../../emit-data.ts';
import type { ITestedOperation } from '../../endpoint-models.ts';
import { keyOf, quote } from '../../../../../generate/index.ts';
import { member, type EndpointWriter, type IGeneratedTest } from '../writer/index.ts';

/** Parameters that choose a page or an order, also when a record has a field with the same name. */
const PAGING =
    /^(?:count|cursor|limit|offset|order|order_?by|page|page_?size|per_?page|size|skip|sort|sort_?by|take)$/iu;

/** The operations that a test of a filter calls. */
interface IFilterOperations {
    /** Lists the records. */
    readonly list: ITestedOperation;
    /** Reads one. */
    readonly read: ITestedOperation;
}

/** The formats of text that people search for by a part of it. */
const SEARCHED_FORMATS: ReadonlySet<unknown> = new Set([undefined, 'email']);

/**
 * Describes the test of each parameter that filters the list on a field of its records.
 *
 * @param writer - Writes for the endpoint.
 * @returns The tests, or none when nothing can read the value of a record to ask for.
 *
 * @internal
 */
export function filterTests(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { own, item, filters } = writer.model;
    const { get: list } = own;
    const { get: read } = item;
    if (list === undefined || read === undefined) {
        return [];
    }
    return list.shape.parameters
        .filter(
            (parameter) =>
                parameter.place === 'query' &&
                filters.includes(parameter.name) &&
                isTestable(writer, read, parameter),
        )
        .map((parameter) => filterTest(writer, { list, read }, parameter));
}

/**
 * Whether a test can tell what a parameter should give.
 *
 * @param writer - Writes for the endpoint.
 * @param read - The operation that reads a record.
 * @param parameter - The parameter, which has the name and type of a field in the list.
 * @returns `false` for one that every request needs, as there is no whole list to compare with, and
 *   for a value that servers write in more than one way, such as a time.
 */
function isTestable(
    writer: EndpointWriter,
    read: ITestedOperation,
    parameter: IParameterShape,
): boolean {
    const { document } = writer.input;
    const { name, required, schema } = parameter;
    const { item } = itemIn(document, read.shape.response);
    const field = mergedSchema(document, item)?.properties.get(name);
    return (
        !required &&
        !PAGING.test(name) &&
        accepts(document, field, schema) &&
        !isUnsteady(mergedSchema(document, field)?.keywords ?? {})
    );
}

/**
 * Whether an API may also give the records that only contain the text that is asked for.
 *
 * @param writer - Writes for the endpoint.
 * @param parameter - The parameter.
 * @returns `true` for text that is free to choose.
 */
function isSearched(writer: EndpointWriter, parameter: IParameterShape): boolean {
    const { types, keywords = {} } = mergedSchema(writer.input.document, parameter.schema) ?? {};
    return (
        types?.[0] === 'string' &&
        allowedValues(keywords) === undefined &&
        SEARCHED_FORMATS.has(keywords['format'])
    );
}

/**
 * Writes what a record belongs to, from the identifiers of the record.
 *
 * @param path - The path of the list.
 * @returns The argument, or `undefined` when the path has no parameters.
 */
function parentOf(path: string): string | undefined {
    const names = parameterNames(path);
    const [first] = names;
    if (first === undefined) {
        return undefined;
    }
    return names.length === 1
        ? `ids${member(first)}`
        : `{ ${names.map((name) => `${keyOf(name)}: ids${member(name)}`).join(', ')} }`;
}

/**
 * Describes the test of one parameter: it asks for the value of a record, and every record in the
 * answer has to have it.
 *
 * @param writer - Writes for the endpoint.
 * @param operations - The operations that list the records and read one.
 * @param parameter - The parameter.
 * @returns The test.
 */
function filterTest(
    writer: EndpointWriter,
    operations: IFilterOperations,
    parameter: IParameterShape,
): IGeneratedTest {
    const { list, read } = operations;
    const { path, own, names } = writer.model;
    const { name } = parameter;
    const parent = parentOf(path);
    const { wrapper } = itemIn(writer.input.document, read.shape.response);
    const reading = `await ${writer.call(read, '', { id: writer.idName(read) })}`;
    const record = wrapper === undefined ? reading : `(${reading})${member(wrapper)}`;
    const needed = optionsName(list);
    const hasQuery = list.shape.parameters.some(
        ({ place, required }) => place === 'query' && required,
    );
    const asked = `query: { ${hasQuery ? '...options.query, ' : ''}${keyOf(name)}: value }`;
    const everything = writer.call(list, '', {
        id: parent,
        options: needed === undefined ? undefined : 'options',
    });
    const call = writer.call(list, '.withResponse', {
        id: parent,
        options: `{ ${needed === undefined ? '' : '...options, '}${asked} }`,
    });
    const place = `${quote(path)}, ${quote(name)}`;
    const wanted = isSearched(writer, parameter) ? ', { containing: value }' : '';
    return {
        kind: 'crud',
        setting: 'filters',
        operation: list,
        title: `filtered by ${name} lists only matches`,
        tags: [],
        needs: 'item',
        steps: {
            arrange: listOf(
                // Under a parent, it would get another parent, and so be in another list.
                own.post !== undefined &&
                    parent === undefined && [
                        '// Another one, for the filter to leave out.',
                        `await ${names.create}({ api });`,
                    ],
                needed !== undefined && `const options = await ${needed}({ api });`,
                `const everything = await ${everything};`,
                `const value = DATA.filterValue(${place}, ${record}, everything);`,
            ),
            act: [`const { data, response } = await ${call};`],
            assert: [
                writer.expectSuccess(list),
                `expect(DATA.listedValues(${place}, data${wanted})).toEqual([value]);`,
            ],
        },
    };
}
