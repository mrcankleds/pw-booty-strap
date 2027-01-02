// Prepares what only OpenAPI 3.2 has, so that the rest of the generator can read it as 3.1.

import { listOf } from '../../../../../lib/values/index.ts';
import {
    childRecord,
    isRecord,
    resolvePointer,
    setOwn,
    type TJsonObject,
} from '../../../spec/json.ts';
import type { SpecDocument } from '../../SpecDocument.ts';

/**
 * Follows a chain of references to its end.
 *
 * @param spec - The whole document.
 * @param node - The first reference.
 * @returns What the last one points at, or `undefined` when that is not an object or the chain loops.
 */
function followChain(spec: SpecDocument, node: TJsonObject): TJsonObject | undefined {
    const seen = new Set<string>();
    let current = node;
    while (typeof current['$ref'] === 'string') {
        const reference = current['$ref'];
        const target = seen.has(reference) ? undefined : resolvePointer(spec.document, reference);
        if (!isRecord(target)) {
            return undefined;
        }
        seen.add(reference);
        current = target;
    }
    return current;
}

/**
 * Replaces the references among the media types of one body.
 *
 * @param spec - The whole document.
 * @param content - The value of a `content` key, changed in place.
 */
function inlineContent(spec: SpecDocument, content: TJsonObject): void {
    for (const [type, media] of Object.entries(content)) {
        const target = type.includes('/') && isRecord(media) ? followChain(spec, media) : undefined;
        if (target) {
            setOwn(content, type, target);
        }
    }
}

/**
 * Puts shared media types, which `components.mediaTypes` holds, where they are used. hey-api does not
 * follow a reference there, and would lose the type of the body.
 *
 * @remarks
 * Only an entry of `content` that is named like a media type counts, because a schema can have a
 * property called `content`. Each use gets the same object, so a small document cannot grow.
 *
 * @param spec - The document, changed in place.
 *
 * @internal
 */
export function inlineMediaTypeRefs(spec: SpecDocument): void {
    const seen = new Set<unknown>();
    const visit = (node: unknown): void => {
        if (typeof node !== 'object' || node === null || seen.has(node)) {
            return;
        }
        seen.add(node);
        if (isRecord(node)) {
            inlineContent(spec, childRecord(node, 'content') ?? {});
        }
        Object.values(node).forEach(visit);
    };
    visit(spec.document);
}

/**
 * Whether a parameter is the whole query string, which hey-api cannot send.
 *
 * @param spec - The whole document.
 * @param parameter - The parameter, which may be a reference.
 * @returns `true` when it is.
 */
function isQueryString(spec: SpecDocument, parameter: unknown): boolean {
    const resolved = spec.follow(parameter);
    return isRecord(resolved) && resolved['in'] === 'querystring';
}

/**
 * Removes the operations whose method hey-api does not know: `QUERY`, and those of
 * `additionalOperations`.
 *
 * @param spec - The document, changed in place.
 * @param warnings - Receives a warning for each one.
 *
 * @internal
 */
export function dropOtherMethods(spec: SpecDocument, warnings: string[]): void {
    for (const [path, pathItem] of Object.entries(childRecord(spec.document, 'paths') ?? {})) {
        if (!isRecord(pathItem)) {
            continue;
        }
        const methods = listOf(
            pathItem['query'] !== undefined && 'QUERY',
            ...Object.keys(childRecord(pathItem, 'additionalOperations') ?? {}),
        );
        delete pathItem['query'];
        delete pathItem['additionalOperations'];
        for (const method of methods) {
            warnings.push(
                `${method} ${path} is left out: the client cannot send ${method} requests.`,
            );
        }
    }
}

/**
 * Removes the parameters that are the whole query string. An operation that needs one is removed
 * with it, because no call to it could succeed.
 *
 * @param spec - The document, changed in place.
 * @param warnings - Receives a warning for each operation that has one.
 *
 * @internal
 */
export function dropQueryStrings(spec: SpecDocument, warnings: string[]): void {
    const holders = new Set<TJsonObject>();
    spec.forEachOperation((path, method, pathItem, operation) => {
        const found = spec
            .parametersOf(pathItem, operation)
            .filter((parameter) => isQueryString(spec, parameter));
        if (found.length === 0) {
            return;
        }
        const isNeeded = found.some((parameter) => parameter['required'] === true);
        if (isNeeded) {
            // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- one of the known methods
            delete pathItem[method.toLowerCase()];
        }
        holders.add(pathItem).add(operation);
        const names = found.map(({ name }) => `"${String(name)}"`).join(' and ');
        warnings.push(
            isNeeded
                ? `${method} ${path} is left out: it needs ${names}, which is the whole query string, and the client cannot send that.`
                : `${method} ${path}: the parameter ${names} is left out. It is the whole query string, which the client cannot send.`,
        );
    });
    for (const holder of holders) {
        const { parameters } = holder;
        if (Array.isArray(parameters)) {
            holder['parameters'] = parameters.filter(
                (parameter: unknown) => !isQueryString(spec, parameter),
            );
        }
    }
}
