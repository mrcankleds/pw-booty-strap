// Patches for the parts of a valid schema that hey-api would turn into wrong or broken code.

import type { TSpecVersion } from '../../../spec/detect-version.ts';
import { isRecord, type TJsonObject } from '../../../spec/json.ts';
import { forEachOperation, parametersOf } from '../../operations/index.ts';
import { arrayItems, isObjectSchema } from '../../schemas.ts';

/**
 * The keys whose text hey-api copies into comments.
 *
 * @internal
 */
const COMMENT_KEYS: readonly string[] = [
    'title',
    'summary',
    'description',
    'deprecated',
    'x-enum-descriptions',
    'x-enum-varnames',
    'x-enumNames',
];

/**
 * The query styles that hey-api can send for each kind of value.
 *
 * @internal
 */
const SENDABLE_STYLES: Readonly<Record<'array' | 'object', readonly unknown[]>> = {
    array: ['form', 'spaceDelimited', 'pipeDelimited'],
    object: ['form', 'deepObject'],
};

/**
 * Makes text safe inside a block comment, by writing each closing mark as `*\/`.
 *
 * @remarks
 * hey-api removes the closing marks itself, but only once, so text such as `*` followed by two
 * slashes still closes the comment and the rest of it becomes code. Nothing is left for it to
 * remove here.
 *
 * @param text - Text from an untrusted document.
 * @returns The text, which cannot end a comment.
 *
 * @internal
 */
export function escapeCommentText(text: string): string {
    return text.replaceAll('*/', String.raw`*\/`);
}

/**
 * Escapes the text under a key that reaches comments: a string, or a list of them.
 *
 * @param value - The value of the key.
 * @returns The escaped value; any other kind of value is returned as it is.
 */
function escapeCommentValue(value: unknown): unknown {
    if (typeof value === 'string') {
        return escapeCommentText(value);
    }
    return Array.isArray(value) ? value.map(escapeCommentValue) : value;
}

/**
 * The format that replaces `int64` and `uint64`. The Zod plugin's number resolver looks for it.
 *
 * @internal
 */
export const WHOLE_NUMBER_FORMAT = 'whole-number';

/**
 * Replaces a 64-bit integer format, which hey-api would parse into a `bigint` although it types the
 * field as `number`. An unsigned integer keeps its lower bound of zero.
 *
 * @remarks
 * `JSON.parse` has already rounded any value beyond `Number.MAX_SAFE_INTEGER` by the time it is
 * checked, so the last digits of such an id cannot be compared. Numbers get
 * {@link WHOLE_NUMBER_FORMAT}, because hey-api's check for a plain integer would reject them.
 *
 * @param node - The schema, changed in place.
 */
function replaceBigIntFormat(node: TJsonObject): void {
    const { format, type } = node;
    if (format !== 'int64' && format !== 'uint64') {
        return;
    }
    const types: readonly unknown[] = Array.isArray(type) ? type : [type];
    if (!types.includes('integer') && !types.includes('number')) {
        delete node['format'];
        return;
    }
    node['format'] = WHOLE_NUMBER_FORMAT;
    if (
        format === 'uint64' &&
        node['minimum'] === undefined &&
        typeof node['exclusiveMinimum'] !== 'number'
    ) {
        node['minimum'] = 0;
    }
}

/**
 * Rewrites a `pattern`, so that hey-api can write it between slashes as a regular expression.
 *
 * @remarks
 * hey-api escapes a slash only when no backslash comes before it. After two backslashes, which
 * stand for one ordinary backslash, the slash would therefore end the expression, and the rest of
 * the pattern would run as code. A line break would do the same. `RegExp.source` is defined to be
 * safe between slashes.
 *
 * @param node - The schema, changed in place.
 * @param warnings - Receives a warning for a pattern that is left out.
 */
function rewritePattern(node: TJsonObject, warnings: string[]): void {
    const { pattern } = node;
    if (typeof pattern !== 'string' || pattern === '') {
        return;
    }
    // Some documents include the delimiters, which hey-api drops as well.
    const body = /^\/[\s\S]*\/$/u.test(pattern) ? pattern.slice(1, -1) : pattern;
    try {
        // hey-api adds the same flag for the same patterns.
        node['pattern'] = new RegExp(body, /\\p\{/iu.test(body) ? 'u' : '').source;
    } catch {
        delete node['pattern'];
        warnings.push(
            `the pattern ${JSON.stringify(pattern)} is not a JavaScript regular expression, so it is not checked.`,
        );
    }
}

/**
 * Escapes comment text, rewrites patterns and replaces 64-bit integer formats everywhere in a
 * document.
 *
 * @remarks
 * Example and default values are patched too. A `$ref` may point into one, so skipping them would
 * let text through to a comment or a regular expression.
 *
 * @param node - The document or a part of it, changed in place.
 * @param warnings - Receives a warning for each pattern that is left out.
 * @param seen - The nodes already visited, as YAML aliases can share one.
 *
 * @internal
 */
export function patchSchemas(node: unknown, warnings: string[], seen = new Set<unknown>()): void {
    if (typeof node !== 'object' || node === null || seen.has(node)) {
        return;
    }
    seen.add(node);
    if (isRecord(node)) {
        for (const key of COMMENT_KEYS) {
            if (Object.hasOwn(node, key)) {
                node[key] = escapeCommentValue(node[key]);
            }
        }
        replaceBigIntFormat(node);
        rewritePattern(node, warnings);
    }
    for (const child of Object.values(node)) {
        patchSchemas(child, warnings, seen);
    }
}

/**
 * Replaces the query styles that hey-api cannot send, such as `deepObject` for an array, with
 * `form`. Without this the generated SDK does not compile.
 *
 * @remarks
 * OpenAPI does not define `deepObject` for an array, so its items are sent as a repeated
 * parameter: `ids=1&ids=2`.
 *
 * @param document - The document, changed in place.
 * @param version - The specification family. Swagger 2.0 has no styles.
 * @param warnings - Receives a warning for each parameter.
 *
 * @internal
 */
export function patchQueryStyles(
    document: TJsonObject,
    version: TSpecVersion,
    warnings: string[],
): void {
    if (version === '2.0') {
        return;
    }
    forEachOperation(document, (path, method, pathItem, operation) => {
        for (const parameter of parametersOf(document, pathItem, operation)) {
            const { style, schema } = parameter;
            if (parameter['in'] !== 'query' || style === undefined) {
                continue;
            }
            const isArray = arrayItems(document, schema) !== undefined;
            const kind = isArray
                ? 'array'
                : isObjectSchema(document, schema)
                  ? 'object'
                  : undefined;
            if (kind === undefined || SENDABLE_STYLES[kind].includes(style)) {
                continue;
            }
            parameter['style'] = 'form';
            parameter['explode'] = style === 'deepObject' || parameter['explode'] === true;
            warnings.push(
                `${method} ${path}: query parameter "${String(parameter['name'])}" is an ${kind} with style ${JSON.stringify(style)}, which cannot be sent; it is sent with style "form" instead.`,
            );
        }
    });
}
