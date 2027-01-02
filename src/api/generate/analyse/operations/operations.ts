// Lists the operations of a normalised document.

import type { THttpMethod } from '../../../types/index.ts';
import { childRecord, isRecord, setOwn } from '../../spec/json.ts';
import { safeUrl } from '../../../../log/format.ts';
import { securityGroupsOf } from './security.ts';
import { streamOf, type IStreamInfo } from './stream-info.ts';
import type { SpecDocument } from '../SpecDocument.ts';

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
 * Replaces every `$ref` path item with its own deep copy of the target, so that each path owns
 * its operations and later in-place patches (such as operation ids) cannot leak between paths.
 *
 * @param spec - The document, changed in place.
 *
 * @internal
 */
export function inlinePathItemRefs(spec: SpecDocument): void {
    const paths = childRecord(spec.document, 'paths');
    if (!paths) {
        return;
    }
    for (const [path, pathItem] of Object.entries(paths)) {
        if (isRecord(pathItem) && typeof pathItem['$ref'] === 'string') {
            const resolved = spec.resolvePathItem(pathItem);
            if (resolved) {
                setOwn(paths, path, structuredClone(resolved));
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
