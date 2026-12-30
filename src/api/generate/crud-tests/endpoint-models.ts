// Describes each endpoint as its generated tests need it: names, operations, and what it belongs to.

import { identifierKeys } from '../../identifier-key.ts';
import { lastParameter, parameterNames } from '../../path-pattern.ts';
import { endpointOf, type IEndpointInfo } from '../analyse/endpoints.ts';
import { splitWords } from '../analyse/normalise/index.ts';
import type { IOperationShape, IOperationInfo } from '../analyse/operations/index.ts';
import { mergedSchema } from '../analyse/schemas.ts';
import type { TJsonObject } from '../spec/json.ts';
import { PLUMBING_SEGMENT, resourceNameOf } from '../analyse/resources.ts';
import { pascalCase } from '../output/emit-text.ts';
import { quote } from '../../../generate/index.ts';

/** The methods that generated tests call. */
export type TTestedMethod = 'delete' | 'get' | 'patch' | 'post' | 'put';

/** An operation, with what its description says about calling it. */
export interface ITestedOperation extends IOperationInfo {
    /** What it sends and answers. */
    readonly shape: IOperationShape;
    /** The name of its request type in `types.gen.ts`. */
    readonly requestType: string;
}

/** An operation that can answer with a stream. */
export interface IStreamedOperation {
    /** The operation. */
    readonly operation: ITestedOperation;
    /** Whether it is on one of the endpoint's items. */
    readonly isItem: boolean;
}

/** An operation that tests cannot call. */
interface IUntestedOperation {
    /** The operation. */
    readonly operation: ITestedOperation;
    /** Why not, for the report. */
    readonly reason: string;
}

/** The names that the generated files use for one endpoint. */
interface IEndpointNames {
    /** The folder of its tests, such as `order-items`. */
    readonly folder: string;
    /** The function that makes the body of a `POST`, such as `newOrderItem`. */
    readonly post: string;
    /** The function that makes the body of a `PUT`, such as `replacementOrderItem`. */
    readonly put: string;
    /** The function that makes the body of a `PATCH`, such as `orderItemChanges`. */
    readonly patch: string;
    /** The function that creates an item, such as `createOrderItem`. */
    readonly create: string;
    /** The function that finds what the endpoint belongs to, such as `orderItemParent`. */
    readonly parent: string;
    /** The variable for one item, such as `orderItem`. */
    readonly item: string;
    /** The variable for the endpoint's client, such as `orderItems`. */
    readonly client: string;
    /** One item in words, such as `an order item`. */
    readonly one: string;
    /** Several items in words, such as `order items`. */
    readonly many: string;
}

/** One endpoint, as its generated tests need it. */
export interface IEndpointModel {
    /** The endpoint's path. */
    readonly path: string;
    /** Whether it holds one thing, such as `/settings`. */
    readonly isSingle: boolean;
    /** Whether `GET` on its own path lists its items, even when they cannot be told apart. */
    readonly hasList: boolean;
    /** The property that holds the items in that answer, when it is not the list itself. */
    readonly listKey: string | undefined;
    /** The fields of its items that the list has a query parameter for. */
    readonly filters: readonly string[];
    /** The names for it. */
    readonly names: IEndpointNames;
    /** The operations on the endpoint's own path. */
    readonly own: Readonly<Partial<Record<TTestedMethod, ITestedOperation>>>;
    /** The operations on one of its items. */
    readonly item: Readonly<Partial<Record<TTestedMethod, ITestedOperation>>>;
    /**
     * The operations that tests cannot call. They are left out of the other two, so that nothing
     * relies on them to create, read or change a record.
     */
    readonly untested: readonly IUntestedOperation[];
    /** The operations that tests read as a stream. Those that answer with JSON as well are also above. */
    readonly streams: readonly IStreamedOperation[];
    /** The path of its items, when it or an endpoint below it has one. */
    readonly itemPath: string | undefined;
    /** The endpoint whose item this one belongs to, when the path says so and the schema has it. */
    readonly parent: IEndpointModel | undefined;
}

/** What {@link endpointModels} works from. */
export interface IModelInput {
    /** The endpoints of the API. */
    readonly endpoints: readonly IEndpointInfo[];
    /** What each operation sends and answers, by id. */
    readonly shapes: ReadonlyMap<string, IOperationShape>;
    /** Names the request type of an operation. */
    readonly requestTypeOf: (id: string) => string;
}

/** Names that a variable cannot have, because the tests or the language use them. */
const TAKEN_NAMES: ReadonlySet<string> = new Set(
    (
        'accepted after answer api apiAs before body broken change creator crypto data everything expect id ids makeBody method name now ' +
        'options original owner parent person pick record response status test theirs value ' +
        'arguments await break case catch class const continue debugger default delete do else enum eval ' +
        'export extends false finally for function if implements import in instanceof interface let new ' +
        'null package private protected public return static super switch this throw true try typeof var ' +
        'void while with yield'
    ).split(' '),
);

/**
 * Lists the parts of a path that name something, without parameters.
 *
 * @param path - The path.
 * @returns The segments, without `api` and versions unless there is nothing else.
 */
function namingSegments(path: string): readonly string[] {
    const segments = path
        .split('/')
        .filter((segment) => !segment.includes('{') && splitWords(segment).length > 0);
    const naming = segments.filter((segment) => !PLUMBING_SEGMENT.test(segment));
    return naming.length > 0 ? naming : segments;
}

/**
 * Gives each key a name that no other key has, whatever their case.
 *
 * @param candidates - For each key, the names that it could have, the best one first.
 * @returns The names, by key. A key whose names are all shared gets a number.
 */
function distinctNames(
    candidates: ReadonlyMap<string, readonly string[]>,
): ReadonlyMap<string, string> {
    const uses = new Map<string, number>();
    for (const names of candidates.values()) {
        for (const name of new Set(names.map((candidate) => candidate.toLowerCase()))) {
            uses.set(name, (uses.get(name) ?? 0) + 1);
        }
    }
    const taken = new Set<string>();
    const chosen = new Map<string, string>();
    for (const [key, names] of candidates) {
        const wanted = names.find((name) => uses.get(name.toLowerCase()) === 1) ?? names.at(-1);
        let name = wanted ?? '';
        for (let count = 2; taken.has(name.toLowerCase()); count += 1) {
            name = `${wanted ?? ''}${String(count)}`;
        }
        taken.add(name.toLowerCase());
        chosen.set(key, name);
    }
    return chosen;
}

/**
 * Names everything that the generated files need for one endpoint.
 *
 * @param path - The endpoint's path.
 * @param name - What one item is called in code, such as `OrderItem`.
 * @param folder - The folder of its tests.
 * @returns The names.
 */
function namesOf(path: string, name: string, folder: string): IEndpointNames {
    const camel = name.charAt(0).toLowerCase() + name.slice(1);
    const one = splitWords(name).join(' ').toLowerCase();
    const segment = splitWords(namingSegments(path).at(-1) ?? '').map((word) => word.toLowerCase());
    const client = segment.map((word, index) => (index === 0 ? word : pascalCase(word))).join('');
    return {
        folder,
        post: `new${name}`,
        put: `replacement${name}`,
        patch: `${camel}Changes`,
        create: `create${name}`,
        parent: `${camel}Parent`,
        item: camel,
        client: /^[a-z]/u.test(client) && !TAKEN_NAMES.has(client) ? client : 'endpoint',
        // Words such as `user` and `unit` start with a consonant sound.
        one: `${/^(?:[aeio]|u(?!ni|r[il]|s[aei]))/u.test(one) ? 'an' : 'a'} ${one}`,
        many: segment.join(' '),
    };
}

/**
 * Names every endpoint.
 *
 * @param paths - The paths of the endpoints.
 * @returns The names, by path.
 */
function nameEndpoints(paths: readonly string[]): ReadonlyMap<string, IEndpointNames> {
    const codeNames = new Map<string, readonly string[]>();
    const folders = new Map<string, readonly string[]>();
    for (const path of paths) {
        const segments = namingSegments(path);
        const whole = segments.map(resourceNameOf);
        // A name cannot start with a digit, and needs a letter.
        const names = [whole.at(-1) ?? '', whole.join('')].map((name) =>
            /^[A-Z]/u.test(name) ? name : `Item${name}`,
        );
        codeNames.set(path, names);
        const words = segments.map((segment) => splitWords(segment).join('-').toLowerCase());
        folders.set(path, [words.join('-') || 'root', `${words.join('-') || 'root'}-`]);
    }
    const code = distinctNames(codeNames);
    const folder = distinctNames(folders);
    return new Map(
        paths.map((path) => [
            path,
            namesOf(path, code.get(path) ?? '', (folder.get(path) ?? '').slice(0, 100)),
        ]),
    );
}

/**
 * Whether an endpoint holds items. The same rule as `THoldsItems` of `test-data.ts` has, so it counts
 * the operations that tests cannot call too.
 *
 * @param endpoint - The endpoint.
 * @returns `true` when it lists, reads or creates items.
 */
function holdsItems(endpoint: IEndpointInfo): boolean {
    const { list, methods } = endpoint;
    return (
        list !== undefined ||
        methods.get('get')?.item !== undefined ||
        methods.get('post')?.collection !== undefined
    );
}

/**
 * Describes every endpoint of an API for its generated tests.
 *
 * @param input - The endpoints and what their operations send and answer.
 * @returns The models, in document order, except that an endpoint comes after the one it belongs to.
 *
 * @internal
 */
export function endpointModels(input: IModelInput): readonly IEndpointModel[] {
    const { endpoints } = input;
    const byPath = new Map(endpoints.map((endpoint) => [endpoint.path, endpoint]));
    const names = nameEndpoints([...byPath.keys()]);
    const itemPaths = new Map<string, string>();
    for (const { path } of endpoints) {
        const owner = ownerPathOf(path);
        if (owner !== undefined && !itemPaths.has(endpointOf(owner).path)) {
            itemPaths.set(endpointOf(owner).path, owner);
        }
    }
    const models = new Map<string, IEndpointModel>();
    const add = (endpoint: IEndpointInfo): IEndpointModel => {
        const { path, methods, isSingle, list } = endpoint;
        const known = models.get(path);
        if (known !== undefined) {
            return known;
        }
        const untested: IUntestedOperation[] = [];
        const streams: IStreamedOperation[] = [];
        const operationsAt = (form: 'collection' | 'item') =>
            Object.fromEntries(
                [...methods].flatMap(([method, forms]) => {
                    const tested = testedOperation(input, forms[form]);
                    if (tested === undefined) {
                        return [];
                    }
                    const reason = untestedReason(tested, form);
                    if (reason !== undefined) {
                        untested.push({ operation: tested, reason });
                        return [];
                    }
                    if (tested.stream !== undefined && isRead(tested, form)) {
                        streams.push({ operation: tested, isItem: form === 'item' });
                    }
                    if (tested.stream?.isOnly === true) {
                        return [];
                    }
                    return [[method, tested]];
                }),
            ) satisfies IEndpointModel['own'];
        const owner = ownerPathOf(path);
        const parent = owner === undefined ? undefined : byPath.get(endpointOf(owner).path);
        const own: IEndpointModel['own'] = operationsAt('collection');
        const item: IEndpointModel['item'] = operationsAt('item');
        const model: IEndpointModel = {
            path,
            isSingle,
            hasList: holdsItems(endpoint),
            listKey: list?.key,
            filters: list?.query ?? [],
            names: names.get(path) ?? namesOf(path, 'Item', 'item'),
            own,
            item,
            untested,
            streams,
            itemPath: pathIn(item, streams) ?? itemPaths.get(path),
            // A path is longer than the one it belongs to, so this ends.
            parent: parent === undefined ? undefined : add(parent),
        };
        models.set(path, model);
        return model;
    };
    endpoints.forEach(add);
    return [...models.values()];
}

/**
 * Finds the path of an endpoint's items in the operations on them.
 *
 * @param item - The operations on an item that answer at once.
 * @param streams - The operations that answer with a stream.
 * @returns The path, or `undefined` when there is no operation on an item.
 */
function pathIn(
    item: IEndpointModel['item'],
    streams: readonly IStreamedOperation[],
): string | undefined {
    const [first] = Object.values(item);
    return (first ?? streams.find(({ isItem }) => isItem)?.operation)?.path;
}

/**
 * Adds to an operation what its tests need to know.
 *
 * @param input - What the operations send and answer.
 * @param operation - The operation, if the endpoint has it.
 * @returns The operation, or `undefined` when there is none.
 */
function testedOperation(
    input: IModelInput,
    operation: IOperationInfo | undefined,
): ITestedOperation | undefined {
    const shape = input.shapes.get(operation?.id ?? '');
    return operation === undefined || shape === undefined
        ? undefined
        : { ...operation, shape, requestType: input.requestTypeOf(operation.id) };
}

/**
 * Says why tests cannot call an operation.
 *
 * @param operation - The operation.
 * @param form - Whether it is on the endpoint's own path or on one of its items.
 * @returns The reason, or `undefined` when they can.
 */
function untestedReason(
    operation: ITestedOperation,
    form: 'collection' | 'item',
): string | undefined {
    const { unsupported } = operation.shape;
    const route = routeOf(operation);
    if (unsupported !== undefined) {
        const { part, type } = unsupported;
        return part === 'request'
            ? `Tests cannot send XML. ${route} takes ${type}.`
            : `Tests cannot read XML. ${route} answers with ${type}.`;
    }
    const { stream } = operation;
    return stream?.isOnly === true && !isRead(operation, form)
        ? `Tests only read the streams of GET, and of POST to an endpoint. ${route} answers with ${stream.type}.`
        : undefined;
}

/**
 * Whether tests read the stream of an operation.
 *
 * @param operation - The operation.
 * @param form - Whether it is on the endpoint's own path or on one of its items.
 * @returns `true` for a `GET`, and for a `POST` whose body tests can make.
 */
function isRead(operation: ITestedOperation, form: 'collection' | 'item'): boolean {
    return operation.method === 'GET' || (operation.method === 'POST' && form === 'collection');
}

/** The variables that the tests of one file share. */
export interface ISharedNames {
    /** Holds one of the endpoint's items, such as `order`. */
    readonly item: string;
    /** Holds what the endpoint belongs to, such as `user`. */
    readonly parent: string;
}

/**
 * Names what the tests of a file share, so that no variable inside a test hides it.
 *
 * @param model - The endpoint.
 * @returns The names.
 *
 * @internal
 */
export function sharedNames(model: IEndpointModel): ISharedNames {
    const { names, parent } = model;
    const isFree = (name: string): boolean => name !== names.client && !TAKEN_NAMES.has(name);
    const item = isFree(names.item) ? names.item : 'record';
    const owner = parent?.names.item ?? 'owner';
    return { item, parent: isFree(owner) && owner !== item ? owner : 'owner' };
}

/**
 * Finds the item that an endpoint belongs to.
 *
 * @param path - The endpoint's path, such as `/users/{id}/orders`.
 * @returns The path of the item, such as `/users/{id}`, or `undefined` when there is none.
 */
function ownerPathOf(path: string): string | undefined {
    const end = path.lastIndexOf('}');
    const owner = path.slice(0, end + 1);
    return end === -1 || !endpointOf(owner).isItem ? undefined : owner;
}

/**
 * Finds the first operation on an endpoint's own path or on its items, to read a type from.
 *
 * @param operations - The operations by method.
 * @returns The operation, if there is one.
 *
 * @internal
 */
export function anyOperation(
    operations: Readonly<Partial<Record<TTestedMethod, ITestedOperation>>>,
): ITestedOperation | undefined {
    return Object.values(operations)[0];
}

/**
 * Writes a method and path the way that the titles of tests name an operation.
 *
 * @param operation - The operation.
 * @returns The route, such as `GET /users/{id}`.
 *
 * @internal
 */
export function routeOf(operation: IOperationInfo): string {
    return `${operation.method} ${operation.path}`;
}

/**
 * Finds the field of a body that holds the identifier of the item itself.
 *
 * @param document - The whole document.
 * @param model - The endpoint.
 * @param schema - The schema of the body.
 * @returns The name of the field, or `undefined` when there is none.
 *
 * @internal
 */
export function identifierField(
    document: TJsonObject,
    model: IEndpointModel,
    schema: unknown,
): string | undefined {
    const names = [...(mergedSchema(document, schema)?.properties.keys() ?? [])];
    return model.itemPath === undefined
        ? undefined
        : identifierKeys(names, lastParameter(model.itemPath))[0];
}

/**
 * Finds the schema of the last parameter in the path of an operation on an item.
 *
 * @param operation - The operation.
 * @returns The schema, or `undefined` when the document does not describe the parameter.
 *
 * @internal
 */
export function identifierSchema(operation: ITestedOperation): unknown {
    const last = lastParameter(operation.path);
    return operation.shape.parameters.find(({ name, place }) => name === last && place === 'path')
        ?.schema;
}

/**
 * Writes the type of the identifier argument that an operation takes.
 *
 * @param operation - An operation whose path has parameters.
 * @returns The type as source text: that of the only parameter, or an object of all of them.
 *
 * @internal
 */
export function identifierType(operation: ITestedOperation): string {
    const type = `${operation.requestType}['path']`;
    return parameterNames(operation.path).length === 1
        ? `${type}[${quote(lastParameter(operation.path))}]`
        : type;
}
