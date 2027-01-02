// Lists the operations of a normalised document.

import { HTTP_METHODS, type THttpMethod } from '../../../types/index.ts';
import {
    childRecord,
    followRef,
    isRecord,
    resolvePointer,
    setOwn,
    type TJsonObject,
} from '../../spec/json.ts';
import { safeUrl } from '../../../../log/format.ts';
import type { SpecDocument } from '../SpecDocument.ts';
import { securityGroupsOf } from './security.ts';
import { streamOf, type IStreamInfo } from './stream-info.ts';

/**
 * One operation of the spec, as the emitter needs to know it.
 *
 * @internal
 */
export interface IOperationInfo {
    /** The canonical operation id, which is also the SDK function name. */
    readonly id: string;
    /** The HTTP method. */
    readonly method: THttpMethod;
    /** The path pattern, such as `/users/{id}`. */
    readonly path: string;
    /** The security requirement groups: schemes within a group are all needed, groups are alternatives. */
    readonly security: readonly (readonly string[])[];
    /** Whether the operation takes a request body. */
    readonly hasBody: boolean;
    /** The stream that it can answer with. */
    readonly stream?: IStreamInfo | undefined;
}

/**
 * The HTTP methods that can appear as keys of a path item.
 *
 * @internal
 */
const PATH_ITEM_METHODS = HTTP_METHODS.map((method) => ({
    method,
    key: method.toLowerCase(),
}));

/**
 * Reads the parameters declared on a path item and an operation, with references followed.
 *
 * @param document - The whole document.
 * @param pathItem - The path item.
 * @param operation - The operation.
 * @returns The parameter objects.
 *
 * @internal
 */
export function parametersOf(
    document: TJsonObject,
    pathItem: TJsonObject,
    operation: TJsonObject,
): TJsonObject[] {
    return [pathItem['parameters'], operation['parameters']].flatMap((list: unknown) =>
        Array.isArray(list)
            ? list
                  .map((entry: unknown) => followRef(document, entry))
                  .filter((entry): entry is TJsonObject => isRecord(entry))
            : [],
    );
}

/**
 * Resolves a path item that is a `$ref` (allowed since OpenAPI 3.1), following chains of
 * references. Sibling keys of the `$ref` override the target's, as the specification says.
 *
 * @param document - The whole document.
 * @param pathItem - The path item, which may be `{ $ref: "#/..." }`.
 * @returns The item itself when it has no `$ref`; otherwise a shallow merge of the target (which
 *   shares its operation objects) and the siblings. `undefined` when the reference does not
 *   resolve to an object or the chain loops.
 *
 * @internal
 */
function resolvePathItem(document: TJsonObject, pathItem: TJsonObject): TJsonObject | undefined {
    const seen = new Set<string>();
    let current = pathItem;
    let overrides: TJsonObject = {};
    while (typeof current['$ref'] === 'string') {
        const reference = current['$ref'];
        if (seen.has(reference)) {
            return undefined;
        }
        seen.add(reference);
        const siblings = Object.entries(current).filter(([key]) => key !== '$ref');
        overrides = { ...Object.fromEntries(siblings), ...overrides };
        const target = resolvePointer(document, reference);
        if (!isRecord(target)) {
            return undefined;
        }
        current = target;
    }
    return seen.size === 0 ? pathItem : { ...current, ...overrides };
}

/**
 * Replaces every `$ref` path item with its own deep copy of the target, so that each path owns
 * its operations and later in-place patches (such as operation ids) cannot leak between paths.
 *
 * @param document - The document, changed in place.
 *
 * @internal
 */
export function inlinePathItemRefs(document: TJsonObject): void {
    const paths = childRecord(document, 'paths');
    if (!paths) {
        return;
    }
    for (const [path, pathItem] of Object.entries(paths)) {
        if (isRecord(pathItem) && typeof pathItem['$ref'] === 'string') {
            const resolved = resolvePathItem(document, pathItem);
            if (resolved) {
                setOwn(paths, path, structuredClone(resolved));
            }
        }
    }
}

/**
 * Calls `visit` for every operation in the document, in document order. Path items that are
 * references are resolved first.
 *
 * @param document - The document.
 * @param visit - Called with the path, method, resolved path item and operation.
 *
 * @internal
 */
export function forEachOperation(
    document: TJsonObject,
    visit: (
        path: string,
        method: THttpMethod,
        pathItem: TJsonObject,
        operation: TJsonObject,
    ) => void,
): void {
    for (const [path, rawItem] of Object.entries(childRecord(document, 'paths') ?? {})) {
        const pathItem = isRecord(rawItem) ? resolvePathItem(document, rawItem) : undefined;
        if (!pathItem) {
            continue;
        }
        for (const { method, key } of PATH_ITEM_METHODS) {
            const operation = pathItem[key];
            if (isRecord(operation)) {
                visit(path, method, pathItem, operation);
            }
        }
    }
}

/**
 * Lists every operation of a normalised document.
 *
 * @param spec - The normalised document, whose operations all have an `operationId`.
 * @returns The operations in document order.
 *
 * @internal
 */
export function listOperations(spec: SpecDocument): IOperationInfo[] {
    const operations: IOperationInfo[] = [];
    spec.forEachOperation((path, method, pathItem, operation) => {
        const id = operation['operationId'];
        if (typeof id !== 'string') {
            return;
        }
        const hasBody = spec.isSwagger
            ? spec
                  .parametersOf(pathItem, operation)
                  .some(({ in: place }) => place === 'body' || place === 'formData')
            : isRecord(spec.follow(operation['requestBody']));
        operations.push({
            id,
            method,
            path,
            security: securityGroupsOf(operation, spec.document),
            hasBody,
            stream: streamOf(operation),
        });
    });
    return operations;
}

/**
 * Warns that credentials will be sent to a server that only the spec names.
 *
 * @remarks
 * A schema is untrusted input. When the config has no `baseUrl`, the server URL comes from the
 * spec, and the API's keys and tokens are sent there.
 *
 * @param specUrl - The base URL taken from the spec, or `undefined` when none is used.
 * @param hasSecurity - Whether the API declares any security scheme.
 * @returns The warning, or `undefined` when there is nothing to warn about.
 *
 * @internal
 */
export function baseUrlCredentialWarning(
    specUrl: string | undefined,
    hasSecurity: boolean,
): string | undefined {
    if (specUrl === undefined || !hasSecurity) {
        return undefined;
    }
    const origin = URL.canParse(specUrl) ? new URL(specUrl).origin : safeUrl(specUrl);
    return `no baseUrl is set, so the server ${origin} from the spec will receive this API's credentials. Check that you trust it, or set baseUrl.`;
}
