// The tests that show that each method of an endpoint works.

import { identifierKeys } from '../../../identifier-key.ts';
import { lastParameter } from '../../../path-pattern.ts';
import { mergedSchema } from '../../analyse/schemas.ts';
import { itemIn } from '../comparable-fields.ts';
import { changedFields } from '../emit-data.ts';
import { identifierField, type ITestedOperation } from '../endpoint-models.ts';
import { keyOf } from '../../../../generate/index.ts';
import { expectStatus, picked, refusals, wrapped, type EndpointWriter } from './EndpointWriter.ts';
import type { IGeneratedTest } from './generated-test.ts';

/**
 * Describes the test of `POST`, which creates and checks a record of its own.
 *
 * @param writer - Writes for the endpoint.
 * @returns The test, or none.
 *
 * @internal
 */
export function createTest(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { own, item, names } = writer.model;
    const { post } = own;
    if (post === undefined) {
        return [];
    }
    const { ownNeed: needs } = writer;
    const comparison = writer.comparison('post', post.shape.response);
    const compares = post.hasBody && comparison.fields.length > 0;
    const call = writer.call(post, '.withResponse', {
        id: needs,
        body: post.hasBody ? 'body' : undefined,
    });
    return [
        {
            kind: 'crud',
            operation: post,
            title: Object.keys(item).length > 0 ? `creates ${names.one}` : 'is accepted',
            tags: [],
            needs,
            steps: {
                arrange: post.hasBody ? [`const body = await ${names.post}({ api });`] : [],
                act: [`const { ${compares ? 'data, ' : ''}response } = await ${call};`],
                assert: [
                    writer.expectSuccess(post),
                    ...(compares
                        ? [`expect(data).toMatchObject(${writer.expected(comparison, 'body')});`]
                        : []),
                ],
            },
        },
    ];
}

/**
 * Describes the test of `GET` on the endpoint's own path.
 *
 * @param writer - Writes for the endpoint.
 * @returns The test, or none.
 *
 * @internal
 */
export function listTest(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { own, isSingle, names } = writer.model;
    const { get } = own;
    if (get === undefined) {
        return [];
    }
    const { ownNeed: needs } = writer;
    const isList = !isSingle && names.many !== '';
    return [
        {
            kind: 'crud',
            operation: get,
            title: isList ? `lists ${names.many}` : 'is answered',
            tags: ['run.smoke'],
            needs,
            steps: {
                act: [
                    `const { response } = await ${writer.call(get, '.withResponse', { id: needs })};`,
                ],
                assert: [writer.expectSuccess(get)],
            },
        },
    ];
}

/**
 * Describes the test of `GET` on an item: it has the right identifier, and holds what the item was
 * created from.
 *
 * @param writer - Writes for the endpoint.
 * @returns The test, or none.
 *
 * @internal
 */
export function readTest(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { model, shared } = writer;
    const { get } = model.item;
    if (get === undefined) {
        return [];
    }
    const { wrapper } = itemIn(writer.input.document, get.shape.response);
    const identifier = expectedIdentifier(writer, get);
    const { fields } = writer.comparison('post', get.shape.response);
    const isCreated = model.own.post?.hasBody === true && fields.length > 0;
    const found = [
        ...(identifier === undefined ? [] : [identifier]),
        ...(isCreated ? [`...${picked(`${shared.item}.body()`, fields)}`] : []),
    ];
    const call = writer.call(get, '.withResponse', { id: writer.idName(get) });
    return [
        {
            kind: 'crud',
            operation: get,
            title: `reads ${model.names.one}`,
            tags: [],
            needs: 'item',
            steps: {
                act: [`const { ${found.length === 0 ? '' : 'data, '}response } = await ${call};`],
                assert: [
                    writer.expectSuccess(get),
                    ...(found.length === 0
                        ? []
                        : [
                              `expect(data).toMatchObject(${wrapped(`{ ${found.join(', ')} }`, wrapper)});`,
                          ]),
                ],
            },
        },
    ];
}

/**
 * Writes the identifier that an item must come back with.
 *
 * @param writer - Writes for the endpoint.
 * @param get - The operation that reads the item.
 * @returns The property as source text, or `undefined` when the response does not hold it.
 */
function expectedIdentifier(writer: EndpointWriter, get: ITestedOperation): string | undefined {
    const { document } = writer.input;
    const { post } = writer.model.own;
    const keyIn = (response: unknown): string | undefined => {
        const properties = mergedSchema(document, itemIn(document, response).item)?.properties;
        return identifierKeys([...(properties?.keys() ?? [])], lastParameter(get.path))[0];
    };
    // An identifier from a `Location` header is text, whatever the item says.
    const isTyped = post === undefined || keyIn(post.shape.response) !== undefined;
    const key = isTyped ? keyIn(get.shape.response) : undefined;
    const value = writer.idValue(get);
    if (key === undefined) {
        return undefined;
    }
    return key === value ? key : `${keyOf(key)}: ${value}`;
}

/**
 * Whether every field that a change test would compare gets the value that it has already.
 *
 * @param writer - Writes for the endpoint.
 * @param method - The method.
 * @param operation - The operation.
 * @param get - The operation that reads the item, whose answer the test compares when there is one.
 * @returns `false` also when there is nothing to compare, as the status is still checked.
 */
function provesNothing(
    writer: EndpointWriter,
    method: 'patch' | 'put',
    operation: ITestedOperation,
    get: ITestedOperation | undefined,
): boolean {
    const { fields } = writer.comparison(method, (get ?? operation).shape.response);
    const { document } = writer.input;
    return fields.length > 0 && changedFields(document, writer.model, method, fields).length === 0;
}

/**
 * Describes the test of `PUT` or `PATCH`.
 *
 * @param writer - Writes for the endpoint.
 * @param method - The method.
 * @returns The test, or none.
 *
 * @internal
 */
export function changeTest(
    writer: EndpointWriter,
    method: 'patch' | 'put',
): readonly IGeneratedTest[] {
    const { isSingle, own, item, names } = writer.model;
    const { get, [method]: operation } = isSingle ? own : item;
    if (operation?.hasBody !== true) {
        return [];
    }
    // A change to the value that the record already has would prove nothing.
    if (provesNothing(writer, method, operation, get)) {
        return [];
    }
    const needs = isSingle ? writer.ownNeed : 'item';
    const id = needs === 'item' ? writer.idName(operation) : needs;
    const { before, check } = changeCheck(writer, operation, method, get, id);
    const readsData = check.some((line) => line.startsWith('expect(data)'));
    const call = writer.call(operation, '.withResponse', { id, body: 'body' });
    return [
        {
            kind: 'crud',
            operation,
            title: `${method === 'put' ? 'replaces' : 'changes'} ${isSingle ? 'it' : names.one}`,
            tags: [],
            needs,
            steps: {
                arrange: [...before, `const body = ${changedBody(writer, operation, method)};`],
                act: [`const { ${readsData ? 'data, ' : ''}response } = await ${call};`],
                assert: [writer.expectSuccess(operation), ...check],
            },
        },
    ];
}

/**
 * Writes the body of a `PUT` or `PATCH`. An item's own identifier in it has to be the right one.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation.
 * @param method - The method.
 * @returns The body, as source text.
 *
 * @internal
 */
export function changedBody(
    writer: EndpointWriter,
    operation: ITestedOperation,
    method: 'patch' | 'put',
): string {
    const { document } = writer.input;
    const made = `await ${writer.model.names[method]}({ api })`;
    const schema = operation.shape.body?.schema;
    const field = identifierField(document, writer.model, schema);
    const isSent = field !== undefined && mergedSchema(document, schema)?.required.has(field);
    if (isSent !== true || writer.model.isSingle) {
        return made;
    }
    const value = writer.idValue(operation);
    return `{ ...(${made}), ${field === value ? field : `${keyOf(field)}: ${value}`} }`;
}

/**
 * Writes the check that a `PUT` or `PATCH` did what it says, by reading the item again when the API
 * can.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation.
 * @param method - The method.
 * @param get - The operation that reads the item.
 * @param id - The item's identifier.
 * @returns What to keep before the request, and what to check after it.
 */
function changeCheck(
    writer: EndpointWriter,
    operation: ITestedOperation,
    method: 'patch' | 'put',
    get: ITestedOperation | undefined,
    id: string | undefined,
): { readonly before: readonly string[]; readonly check: readonly string[] } {
    const comparison = writer.comparison(method, (get ?? operation).shape.response);
    const { fields, wrapper } = comparison;
    if (fields.length === 0) {
        return { before: [], check: [] };
    }
    const sent = writer.expected(comparison, 'body');
    if (get === undefined) {
        return { before: [], check: [`expect(data).toMatchObject(${sent});`] };
    }
    const reading = `await ${writer.call(get, '', { id })}`;
    // The fields that a PATCH does not send have to stay as they were.
    const keepsOthers = method === 'patch' && fields.length > 1 && wrapper === undefined;
    return keepsOthers
        ? {
              before: [`const before = ${reading};`],
              check: [
                  `expect(${reading}).toMatchObject({ ...${picked('before', fields)}, ...${sent} });`,
              ],
          }
        : { before: [], check: [`expect(${reading}).toMatchObject(${sent});`] };
}

/**
 * Describes the test of `DELETE` on an item. A `DELETE` on a whole endpoint is never called.
 *
 * @param writer - Writes for the endpoint.
 * @returns The test, or none.
 *
 * @internal
 */
export function removeTest(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { item, names } = writer.model;
    const { delete: remove, get } = item;
    if (remove === undefined || remove.hasBody) {
        return [];
    }
    const id = writer.idName(remove);
    return [
        {
            kind: 'crud',
            operation: remove,
            title: `deletes ${names.one}`,
            tags: [],
            needs: 'item',
            isLast: true,
            steps: {
                act: [
                    `const { response } = await ${writer.call(remove, '.withResponse', { id })};`,
                ],
                assert: [
                    writer.expectSuccess(remove),
                    ...(get === undefined
                        ? []
                        : [
                              `const { status } = await ${writer.call(get, '.raw', { id })};`,
                              expectStatus('status', refusals(get, [404, 410])),
                          ]),
                ],
            },
        },
    ];
}
