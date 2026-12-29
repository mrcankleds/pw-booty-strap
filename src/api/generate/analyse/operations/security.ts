// Finds which security schemes an operation needs, as named in the spec.

import type { TSecurityScheme } from '../../../types/index.ts';
import type { TSpecVersion } from '../../spec/detect-version.ts';
import { childRecord, isRecord, type TJsonObject } from '../../spec/json.ts';

/**
 * Lists the security requirement groups of an operation.
 *
 * @remarks
 * An operation's own `security` replaces the document-level one, so `security: []` means none.
 * Each group is one requirement object: its schemes are all needed (AND), and any one group
 * suffices (OR). An empty group (`{}`) means that anonymous access is allowed.
 *
 * @param operation - The operation object.
 * @param document - The whole document, for its root-level `security`.
 * @returns The groups of scheme names, in document order.
 *
 * @internal
 */
export function securityGroupsOf(operation: TJsonObject, document: TJsonObject): string[][] {
    const requirements = Array.isArray(operation['security'])
        ? operation['security']
        : document['security'];
    if (!Array.isArray(requirements)) {
        return [];
    }
    return requirements.flatMap((requirement: unknown) =>
        isRecord(requirement) ? [Object.keys(requirement)] : [],
    );
}

/**
 * Matches an HTTP token (RFC 9110), the grammar of header and cookie names.
 *
 * @internal
 */
const HTTP_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u;

/**
 * Rejects an API key header or cookie name that is not a valid HTTP token.
 *
 * @param label - The scheme's name in the document, for the error message.
 * @param name - The `name` entry of the scheme.
 * @param place - The `in` entry of the scheme.
 * @throws An `Error` when the name is sent in a header or cookie and is not an HTTP token.
 */
function assertValidApiKeyName(label: string, name: unknown, place: unknown): void {
    if (
        typeof name === 'string' &&
        (place === 'header' || place === 'cookie') &&
        !HTTP_TOKEN.test(name)
    ) {
        throw new Error(
            `The security scheme "${label}" sends its API key in a ${place} called ${JSON.stringify(name)}, which is not a valid HTTP ${place} name (letters, digits and !#$%&'*+-.^_\`|~ only). Fix "name" in the spec.`,
        );
    }
}

/**
 * Describes an API key scheme.
 *
 * @param name - The `name` entry of the scheme.
 * @param place - The `in` entry of the scheme.
 * @returns The description, or `undefined` when the name or location is unsupported.
 */
function describeApiKey(name: unknown, place: unknown): TSecurityScheme | undefined {
    return typeof name === 'string' &&
        (place === 'header' || place === 'query' || place === 'cookie')
        ? { type: 'apiKey', in: place, name }
        : undefined;
}

/**
 * Describes an HTTP authentication scheme.
 *
 * @param scheme - The `scheme` entry of the definition.
 * @returns The description, or `undefined` for schemes other than bearer and basic.
 */
function describeHttp(scheme: unknown): TSecurityScheme | undefined {
    const kind = typeof scheme === 'string' ? scheme.toLowerCase() : '';
    return kind === 'bearer' || kind === 'basic' ? { type: 'http', scheme: kind } : undefined;
}

/**
 * Reads how one scheme definition sends its credential.
 *
 * @param label - The scheme's name in the document, for error messages.
 * @param scheme - The scheme object from the document.
 * @returns The supported description, or `undefined` for schemes such as digest.
 * @throws An `Error` when an API key header or cookie name is not a valid HTTP token, because
 *   the name is sent on the wire and a hostile one could inject further headers or cookies.
 */
function describeScheme(label: string, scheme: TJsonObject): TSecurityScheme | undefined {
    const { type, name } = scheme;
    const place = scheme['in'];
    switch (type) {
        case 'apiKey':
            assertValidApiKeyName(label, name, place);
            return describeApiKey(name, place);
        case 'basic':
            return { type: 'http', scheme: 'basic' };
        case 'http':
            return describeHttp(scheme['scheme']);
        case 'oauth2':
        case 'openIdConnect':
            return { type };
        default:
            return undefined;
    }
}

/**
 * Describes the document's supported security schemes by name.
 *
 * @param document - The normalised document.
 * @param version - The detected OpenAPI or Swagger version.
 * @returns The schemes whose credentials the runtime knows how to send.
 * @throws An `Error` when an API key header or cookie name is not a valid HTTP token.
 *
 * @internal
 */
export function securitySchemesOf(
    document: TJsonObject,
    version: TSpecVersion,
): Record<string, TSecurityScheme> {
    const definitions =
        version === '2.0'
            ? childRecord(document, 'securityDefinitions')
            : childRecord(childRecord(document, 'components') ?? {}, 'securitySchemes');
    return Object.fromEntries(
        Object.entries(definitions ?? {}).flatMap(([name, scheme]): [string, TSecurityScheme][] => {
            const described = isRecord(scheme) ? describeScheme(name, scheme) : undefined;
            return described === undefined ? [] : [[name, described]];
        }),
    );
}
