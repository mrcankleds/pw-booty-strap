// The tests that show that each method of an endpoint works.

import { mergedSchema } from '../../analyse/schemas.ts';
import { itemIn, ownKeyIn } from '../comparable-fields.ts';
import { changedFields, itemSent, type TBodyMethod } from '../emit-data.ts';
import { identifierField, type ITestedOperation } from '../endpoint-models.ts';
import { keyOf, quote } from '../../../../generate/index.ts';
import { expectStatus, picked, wrapped, type EndpointWriter } from './EndpointWriter.ts';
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
    const { fields, sentIn } = writer.comparison('post', get.shape.response);
    const created = `${shared.item}.body(${sentIn === undefined ? '' : quote(sentIn)})`;
    const isCreated = model.own.post?.hasBody === true && fields.length > 0;
    const found = [
        ...(identifier === undefined ? [] : [identifier]),
        ...(isCreated ? [`...${picked(created, fields)}`] : []),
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
    const keyIn = (response: unknown): string | undefined =>
        ownKeyIn(document, itemIn(document, response).item, get.path);
    // An identifier from a `Location` header is text, whatever the item says.
    const isTyped = post === undefined || keyIn(post.shape.response) !== undefined;
    const key = isTyped ? keyIn(get.shape.response) : undefined;
    if (key === undefined) {
        return undefined;
    }
    return idProperty(writer, get, itemIn(document, get.shape.response).item, key);
}

/**
 * Writes the property of a body that holds an item's own identifier.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation on the item.
 * @param item - The schema of the item in the body.
 * @param key - The name of the property.
 * @returns The property as source text, such as `id` or `id: String(id)`.
 */
function idProperty(
    writer: EndpointWriter,
    operation: ITestedOperation,
    item: unknown,
    key: string,
): string {
    const schema = mergedSchema(writer.input.document, item)?.properties.get(key);
    const value = writer.idValue(operation, schema);
    return key === value ? key : `${keyOf(key)}: ${value}`;
}

/**
 * Whether a change test would send only values that the item has already.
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
    const compared = writer.comparison(method, (get ?? operation).shape.response);
    const { document } = writer.input;
    const { sentIn } = compared;
    // A field that cannot be compared, such as a time, is still a change that the API has to accept.
    const { schema } = itemSent(document, operation, sentIn);
    const fields = [...(mergedSchema(document, schema)?.properties.keys() ?? [])];
    return (
        compared.fields.length > 0 &&
        changedFields(document, writer.model, method, { fields, sentIn }).length === 0
    );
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
                arrange: [...before, `const body = ${requestBody(writer, operation, method)};`],
                act: [`const { ${readsData ? 'data, ' : ''}response } = await ${call};`],
                assert: [writer.expectSuccess(operation), ...check],
            },
        },
    ];
}

/**
 * Finds the identifier that the body of a `PUT` or `PATCH` has to repeat.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation.
 * @param method - The method.
 * @returns The property as source text, or `undefined` when the body does not need one.
 */
function repeatedId(
    writer: EndpointWriter,
    operation: ITestedOperation,
    method: TBodyMethod,
): string | undefined {
    const { document } = writer.input;
    const { item, wrapper } = itemIn(document, operation.shape.body?.schema);
    const key = identifierField(document, writer.model, item);
    const required = mergedSchema(document, item)?.required ?? new Set<string>();
    // Of an item in a wrapper that requires nothing, every field is sent.
    const isSent =
        key !== undefined && (required.has(key) || (wrapper !== undefined && required.size === 0));
    return isSent && method !== 'post' && !writer.model.isSingle
        ? idProperty(writer, operation, item, key)
        : undefined;
}

/**
 * Writes the body of a request. An item's own identifier in a `PUT` or `PATCH` has to be the right one,
 * also when the body wraps the item, as JSON:API does.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation.
 * @param method - The method.
 * @param change - The variable with fields to change in the body, if there is one.
 * @returns The body, as source text.
 *
 * @internal
 */
export function requestBody(
    writer: EndpointWriter,
    operation: ITestedOperation,
    method: TBodyMethod,
    change?: string,
): string {
    const made = `await ${writer.model.names[method]}({ api })`;
    const { wrapper } = itemIn(writer.input.document, operation.shape.body?.schema);
    const own = repeatedId(writer, operation, method);
    const parts = [
        `...(${made})`,
        ...(own === undefined || wrapper !== undefined ? [] : [own]),
        ...(change === undefined ? [] : [`...${change}`]),
    ];
    const body = parts.length === 1 ? made : `{ ${parts.join(', ')} }`;
    return own === undefined || wrapper === undefined
        ? body
        : `DATA.withOwnId(${body}, ${quote(wrapper)}, { ${own} })`;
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
                              expectStatus('status', writer.refusals(get, 'unknownId', [404, 410])),
                          ]),
                ],
            },
        },
    ];
}
