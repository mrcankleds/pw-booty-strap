// The tests of who may do what. They run once for each person that `permissions` in `test-data.ts` is
// about, so that a change to it counts without generating again.

import { parameterNames } from '../../../../path-pattern.ts';
import { arrayItems, mergedSchema } from '../../../analyse/schemas.ts';
import { optionsName, type TBodyMethod } from '../../emit-data.ts';
import { ownKeyIn, type IComparison } from '../../comparable-fields.ts';
import type { ITestedOperation } from '../../endpoint-models.ts';
import { quote } from '../../../../../generate/index.ts';
import { testsOfChanges } from './change-tests.ts';
import {
    picked,
    wrapped,
    type EndpointWriter,
    type IGeneratedTest,
    type ITestPeople,
} from '../writer/index.ts';
import { requestBody } from './working-tests.ts';

/** The variable with the client of whoever a test runs as. */
const THEIRS = 'theirs';

/** Something that people can do with an endpoint. */
interface IAction {
    /** Its name in `permissions`. */
    readonly name: string;
    /** The operation that does it. */
    readonly operation: ITestedOperation;
    /** The method, when it sends a body. */
    readonly method?: TBodyMethod;
}

/**
 * Describes the permission tests of an endpoint.
 *
 * @param writer - Writes for the endpoint.
 * @returns The tests, or none in a project without identities.
 *
 * @internal
 */
export function permissionTests(writer: EndpointWriter): readonly IGeneratedTest[] {
    return writer.input.imports.identities === undefined
        ? []
        : [
              ...actionsBefore(writer).flatMap((action) => testsOf(writer, action)),
              ...testsOfChanges(writer, (either, method, operation) =>
                  testsOf(either, { name: method, operation, method }),
              ),
              ...testsOfDelete(writer),
          ];
}

/**
 * Describes the tests of everybody who may, or may not, do one thing.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What they do.
 * @returns The tests.
 */
function testsOf(writer: EndpointWriter, action: IAction): readonly IGeneratedTest[] {
    return [
        ...allowedTest(writer, action),
        ...(action.name === 'list' ? limitedTest(writer, action.operation) : []),
        refusedTest(writer, action),
    ];
}

/**
 * Describes the tests of who may delete an item.
 *
 * @param writer - Writes for the endpoint.
 * @returns The tests, or none for an endpoint without such a `DELETE`.
 */
function testsOfDelete(writer: EndpointWriter): readonly IGeneratedTest[] {
    const { delete: operation } = writer.model.item;
    return operation === undefined || operation.hasBody
        ? []
        : testsOf(writer, { name: 'delete', operation });
}

/**
 * Lists what people can do with an endpoint before they change or delete anything in it.
 *
 * @param writer - Writes for the endpoint.
 * @returns The actions, in the order of the CRUD tests.
 */
function actionsBefore(writer: EndpointWriter): readonly IAction[] {
    const { own, item, hasList } = writer.model;
    return [
        ...(own.post === undefined
            ? []
            : [
                  {
                      name: 'post',
                      operation: own.post,
                      ...(own.post.hasBody ? { method: 'post' as const } : {}),
                  },
              ]),
        ...(own.get === undefined ? [] : [{ name: hasList ? 'list' : 'get', operation: own.get }]),
        ...(item.get === undefined ? [] : [{ name: 'get', operation: item.get }]),
    ];
}

/**
 * Whether an action is about one item of the endpoint.
 *
 * @param writer - Writes for the endpoint.
 * @param action - The action.
 * @returns `true` when its path has the item's identifier.
 */
function isOnItem(writer: EndpointWriter, action: IAction): boolean {
    return Object.values(writer.model.item).includes(action.operation);
}

/**
 * Writes a request as whoever the test runs as.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What they do.
 * @returns The call.
 */
function theirCall(writer: EndpointWriter, action: IAction): string {
    const { operation, method } = action;
    const options = optionsName(operation);
    return writer.call(operation, '.raw', {
        client: THEIRS,
        id: isOnItem(writer, action) ? writer.idName(operation) : writer.ownNeed,
        body: method === undefined ? undefined : 'body',
        options:
            options === undefined
                ? 'person.options'
                : `{ ...(await ${options}({ api })), ...person.options }`,
    });
}

/**
 * Writes the statement that makes the body of a request.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What it is for.
 * @returns The statement, or none when nothing is sent.
 */
function bodyLines(writer: EndpointWriter, action: IAction): readonly string[] {
    const { operation, method } = action;
    if (method === undefined) {
        return [];
    }
    return [`const body = ${requestBody(writer, operation, method)};`];
}

/**
 * Says which people a test runs for.
 *
 * @param who - How they are chosen.
 * @param writer - Writes for the endpoint.
 * @param action - What they do.
 * @param outcome - What has to happen.
 * @returns The title of the test.
 */
function people(
    who: ITestPeople['who'],
    writer: EndpointWriter,
    action: IAction,
    outcome: string,
): ITestPeople {
    const args = [
        quote(writer.model.path),
        ...(who === 'limited' ? [] : [writer.nameOf(action.name)]),
    ];
    return { who, args, outcome };
}

/**
 * Describes the test of everybody who may do something. With a record of their own, or else with one
 * that somebody else created.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What they do.
 * @returns The test. An item that was there before is not deleted once for each person.
 */
function allowedTest(writer: EndpointWriter, action: IAction): readonly IGeneratedTest[] {
    const { operation, name } = action;
    const { own, names, path } = writer.model;
    const usesItem = isOnItem(writer, action);
    const creates = usesItem && own.post !== undefined;
    if (name === 'delete' && !creates) {
        return [];
    }
    return [
        {
            kind: 'permissions',
            setting: 'permissions',
            operation,
            title: people('allowed', writer, action, 'is allowed'),
            tags: ['security.auth'],
            needs: usesItem ? (creates ? undefined : 'item') : writer.ownNeed,
            steps: {
                arrange: [
                    ...(creates
                        ? [
                              `const creator = DATA.creatorFor(${quote(path)}, person, { api, apiAs });`,
                              `const ${writer.idName(operation)} = await ${names.create}({ api, creator });`,
                          ]
                        : []),
                    ...bodyLines(writer, action),
                ],
                act: [`const { status } = await ${theirCall(writer, action)};`],
                assert: [writer.expectSuccess(operation, 'status')],
            },
        },
    ];
}

/**
 * Describes the test of everybody who may not do something: they are refused, and the record is
 * still there as it was.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What they try.
 * @returns The test.
 */
function refusedTest(writer: EndpointWriter, action: IAction): IGeneratedTest {
    const { operation } = action;
    const { before, after } = stillThere(writer, action);
    return {
        kind: 'permissions',
        setting: 'permissions',
        operation,
        title: people('refused', writer, action, 'is refused'),
        tags: ['check.negative', 'security.auth'],
        needs: isOnItem(writer, action) ? 'item' : writer.ownNeed,
        steps: {
            arrange: [...before, ...bodyLines(writer, action)],
            act: [`const { status } = await ${theirCall(writer, action)};`],
            assert: ['expect(person.refusals, person.hint).toContain(status);', ...after],
        },
    };
}

/**
 * Finds what reads the record that an action is about.
 *
 * @param writer - Writes for the endpoint.
 * @param action - The action.
 * @returns The operation, or `undefined` when there is none, or the action is not about a record.
 */
function readerFor(writer: EndpointWriter, action: IAction): ITestedOperation | undefined {
    const { isSingle, own, item } = writer.model;
    if (isOnItem(writer, action)) {
        return item.get;
    }
    return isSingle && action.method !== undefined ? own.get : undefined;
}

/**
 * Finds fields that a refused request could have changed: those that it sends, or else those that any
 * method sends.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What was tried.
 * @param get - The operation that reads the record.
 * @returns The fields, or none when the schemas share none.
 */
function fieldsToKeep(
    writer: EndpointWriter,
    action: IAction,
    get: ITestedOperation,
): Pick<IComparison, 'fields' | 'wrapper'> {
    const first = action.method === undefined ? [] : [action.method];
    return (
        [...first, ...(['put', 'post', 'patch'] as const)]
            .map((method) => writer.comparison(method, get.shape.response))
            .find(({ fields }) => fields.length > 0) ?? { fields: [], wrapper: undefined }
    );
}

/**
 * Writes the check that a record is as it was before somebody was refused. It also shows that a `404`
 * was not about a record that does not exist.
 *
 * @param writer - Writes for the endpoint.
 * @param action - What they tried.
 * @returns What to keep before the request, and what to check after it. Nothing when the request is
 *   not about a record, or when nothing can read it.
 */
function stillThere(
    writer: EndpointWriter,
    action: IAction,
): { readonly before: readonly string[]; readonly after: readonly string[] } {
    const get = readerFor(writer, action);
    if (get === undefined) {
        return { before: [], after: [] };
    }
    const id = isOnItem(writer, action) ? writer.idName(action.operation) : writer.ownNeed;
    const { fields, wrapper } = fieldsToKeep(writer, action, get);
    if (action.operation === get || fields.length === 0) {
        const after = `expect((await ${writer.call(get, '.raw', { id })}).status).toBe(200);`;
        return { before: [], after: [after] };
    }
    const reading = `await ${writer.call(get, '', { id })}`;
    const source = wrapper === undefined ? 'original' : `original.${wrapper}`;
    return {
        before: [`const original = ${reading};`],
        after: [`expect(${reading}).toMatchObject(${wrapped(picked(source, fields), wrapper)});`],
    };
}

/**
 * Whether the items in a list say which record they are.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation that lists them.
 * @returns `true` when they have the identifier that the path of an item needs.
 */
function listsIdentifiers(writer: EndpointWriter, operation: ITestedOperation): boolean {
    const { itemPath, listKey } = writer.model;
    const { document } = writer.input;
    const { response } = operation.shape;
    const list =
        listKey === undefined
            ? response
            : mergedSchema(document, response)?.properties.get(listKey);
    return (
        itemPath !== undefined &&
        ownKeyIn(document, arrayItems(document, list), itemPath) !== undefined
    );
}

/**
 * Describes the test of everybody who may only see their own records in a list.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation that lists them.
 * @returns The test, or none when the list does not say which record is which.
 */
function limitedTest(
    writer: EndpointWriter,
    operation: ITestedOperation,
): readonly IGeneratedTest[] {
    const { own, path } = writer.model;
    if (
        own.post === undefined ||
        parameterNames(path).length > 0 ||
        !listsIdentifiers(writer, operation)
    ) {
        return [];
    }
    const action = { name: 'list', operation };
    return [
        {
            kind: 'permissions',
            setting: 'permissions',
            operation,
            title: people('limited', writer, action, "leaves out somebody else's"),
            tags: ['security.auth'],
            needs: 'item',
            steps: {
                arrange: [
                    `const everything = await ${writer.call(operation, '.raw', {})};`,
                    `DATA.skipUnlessListed(${quote(path)}, everything.body, id);`,
                ],
                act: [`const answer = await ${theirCall(writer, action)};`],
                assert: [
                    writer.expectSuccess(operation, 'answer.status'),
                    `expect(DATA.listed(${quote(path)}, answer.body)).not.toContain(String(id));`,
                ],
            },
        },
    ];
}
