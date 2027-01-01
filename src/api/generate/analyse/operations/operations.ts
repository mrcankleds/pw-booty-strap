// Lists the operations of a normalised document and finds its base URL.

import { HTTP_METHODS, type THttpMethod } from '../../../types/index.ts';
import type { TSpecVersion } from '../../spec/detect-version.ts';
import {
    childRecord,
    followRef,
    isRecord,
    ownValue,
    resolvePointer,
    setOwn,
    type TJsonObject,
} from '../../spec/json.ts';
import { withoutTrailingSlashes } from '../../../../lib/values/index.ts';
import { safeUrl } from '../../../../log/format.ts';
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
 * @param document - The normalised document, whose operations all have an `operationId`.
 * @param version - The specification family, which decides where bodies are declared.
 * @returns The operations in document order.
 *
 * @internal
 */
export function listOperations(document: TJsonObject, version: TSpecVersion): IOperationInfo[] {
    const operations: IOperationInfo[] = [];
    forEachOperation(document, (path, method, pathItem, operation) => {
        const id = operation['operationId'];
        if (typeof id !== 'string') {
            return;
        }
        const hasBody =
            version === '2.0'
                ? parametersOf(document, pathItem, operation).some(
                      ({ in: place }) => place === 'body' || place === 'formData',
                  )
                : isRecord(followRef(document, operation['requestBody']));
        operations.push({
            id,
            method,
            path,
            security: securityGroupsOf(operation, document),
            hasBody,
            stream: streamOf(operation),
        });
    });
    return operations;
}

/**
 * Finds the API's base URL from the spec: the first server (3.x) or host and base path (2.0).
 *
 * @param document - The document.
 * @param version - The specification family.
 * @returns An absolute URL without a trailing slash, or `undefined` when the spec has none.
 *
 * @internal
 */
export function baseUrlOf(document: TJsonObject, version: TSpecVersion): string | undefined {
    const url = version === '2.0' ? swaggerBaseUrl(document) : openApiBaseUrl(document);
    return url !== undefined && /^https?:\/\//u.test(url)
        ? withoutTrailingSlashes(url.replace(/^(https?:\/\/)[^/?#]*@/u, '$1'))
        : undefined;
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

/**
 * Builds the base URL of a Swagger 2.0 document.
 *
 * @param document - The document.
 * @returns The URL, or `undefined` without a `host`.
 */
function swaggerBaseUrl(document: TJsonObject): string | undefined {
    const host = document['host'];
    if (typeof host !== 'string') {
        return undefined;
    }
    const schemes = document['schemes'];
    const scheme = Array.isArray(schemes) && typeof schemes[0] === 'string' ? schemes[0] : 'http';
    const basePath = typeof document['basePath'] === 'string' ? document['basePath'] : '';
    return `${scheme}://${host}${basePath}`;
}

/**
 * Builds the base URL from the first server of an OpenAPI 3.x document.
 *
 * @param document - The document.
 * @returns The URL with variables replaced by their defaults, or `undefined` without servers.
 */
function openApiBaseUrl(document: TJsonObject): string | undefined {
    const servers = document['servers'];
    const server: unknown = Array.isArray(servers) ? servers[0] : undefined;
    if (!isRecord(server) || typeof server['url'] !== 'string') {
        return undefined;
    }
    const variables = childRecord(server, 'variables') ?? {};
    return server['url'].replace(/\{([^}]+)\}/gu, (whole: string, name: string) => {
        const variable = ownValue(variables, name);
        return isRecord(variable) && typeof variable['default'] === 'string'
            ? variable['default']
            : whole;
    });
}
