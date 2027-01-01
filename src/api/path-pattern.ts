// Turns OpenAPI path templates such as `/users/{id}` into regular expressions.

import { escapeRegExp, withoutTrailingSlashes } from '../lib/values/index.ts';

/**
 * Writes a path template as a regular-expression source.
 *
 * @param path - A path such as `/users/{id}`.
 * @param segment - The source that stands for each `{parameter}`.
 * @returns The source, without anchors.
 */
function templateSource(path: string, segment: string): string {
    return path
        .split(/(\{[^{}]+\})/u)
        .map((part) => (part.startsWith('{') ? segment : escapeRegExp(part)))
        .join('');
}

/**
 * Decodes one segment of a URL path.
 *
 * @param segment - The segment.
 * @returns The value, or the segment itself when its encoding is damaged.
 */
function decoded(segment: string): string {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
}

/**
 * Encodes a path template as a URL encodes a path, keeping the braces of each `{parameter}`.
 *
 * @param template - A path such as `/users/{id}`.
 * @returns The encoded path, without slashes at either end.
 */
function encodedTemplate(template: string): string {
    const { pathname } = new URL(`http://localhost/${template.replace(/^\/+/u, '')}`);
    return withoutTrailingSlashes(pathname.replace(/^\/+/u, ''))
        .replace(/%7B/gu, '{')
        .replace(/%7D/gu, '}');
}

/**
 * Converts a path template into a regular-expression source, where each `{parameter}` matches
 * one path segment. The template is encoded as a URL would encode it.
 *
 * @param path - A path such as `/users/{id}`.
 * @returns The source, without anchors or a slash at the end.
 *
 * @internal
 */
export function pathPattern(path: string): {
    /** The regular-expression source, without anchors. */
    readonly source: string;
} {
    return { source: templateSource(`/${encodedTemplate(path)}`, '[^/]+') };
}

/**
 * Reads the parameters of a template from a URL path, when the path is still the template's.
 *
 * @remarks
 * A `{parameter}` stands for exactly one non-empty segment, so a value that the URL parser reads
 * as a dot segment (`.`, `..` or `%2e%2e`), or an empty value, does not match. The template is
 * encoded as a URL would encode it first, and extra slashes after the base path or at the end are
 * allowed.
 *
 * @param pathname - The path that would be sent, from a parsed URL.
 * @param basePath - The pathname of the base URL.
 * @param template - A path such as `/users/{id}`.
 * @returns The decoded value of each parameter, or `undefined` when the path does not match.
 *
 * @internal
 */
export function readTemplate(
    pathname: string,
    basePath: string,
    template: string,
): Readonly<Record<string, string>> | undefined {
    const encoded = encodedTemplate(template);
    const prefix = escapeRegExp(withoutTrailingSlashes(basePath));
    const rest = encoded === '' ? '/*' : `/+${templateSource(encoded, '([^/]+)')}/?`;
    const values = new RegExp(`^${prefix}${rest}$`, 'u').exec(pathname)?.slice(1);
    if (values === undefined) {
        return undefined;
    }
    const names = [...template.matchAll(/\{([^{}]+)\}/gu)].map(([, name]) => name ?? '');
    return Object.fromEntries(names.map((name, index) => [name, decoded(values[index] ?? '')]));
}

/**
 * Tells whether a URL path is still the path of a template below a base path, as
 * {@link readTemplate} decides it.
 *
 * @param pathname - The path that would be sent, from a parsed URL.
 * @param basePath - The pathname of the base URL.
 * @param template - A path such as `/users/{id}`.
 * @returns Whether the path matches.
 *
 * @internal
 */
export function followsTemplate(pathname: string, basePath: string, template: string): boolean {
    return readTemplate(pathname, basePath, template) !== undefined;
}

/**
 * Lists the names of the parameters in a path template.
 *
 * @param path - A path such as `/users/{id}`.
 * @returns The names, in path order.
 *
 * @internal
 */
export function parameterNames(path: string): string[] {
    return [...path.matchAll(/\{([^{}]+)\}/gu)].map((match) => match[1] ?? '');
}

/**
 * Names the last parameter of a path, which tells the items of an endpoint apart.
 *
 * @param path - A path such as `/users/{id}/orders/{orderId}`.
 * @returns The name, such as `orderId`.
 *
 * @internal
 */
export function lastParameter(path: string): string {
    return parameterNames(path).at(-1) ?? '';
}
