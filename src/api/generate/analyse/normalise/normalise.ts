// Patches an in-memory copy of the spec so that hey-api's output is predictable and strict.
// The user's files are never touched.

import { arrayOf, capitalised, uniqueName } from '../../../../lib/values/index.ts';
import type { THttpMethod } from '../../../types/index.ts';
import type { TSpecVersion } from '../../spec/detect-version.ts';
import {
    childRecord,
    followRef,
    isRecord,
    resolvePointer,
    setOwn,
    type TJsonObject,
} from '../../spec/json.ts';
import {
    describeFiles,
    describeForms,
    dropOtherMethods,
    dropQueryStrings,
    inlineMediaTypeRefs,
    moveStreams,
    patchQueryStyles,
    patchSchemas,
} from './patches/index.ts';
import { forEachOperation, inlinePathItemRefs, parametersOf } from '../operations/index.ts';
import { SpecDocument } from '../SpecDocument.ts';

/**
 * What {@link normaliseSpec} should change.
 *
 * @public
 */
export interface INormaliseOptions {
    /** Treat POST, PUT and PATCH bodies as required unless the spec says otherwise. */
    readonly requireBodies: boolean;
    /** Mark every declared property of response-only schemas as required. */
    readonly requireResponseFields: boolean;
}

/**
 * The patched copy of a document.
 *
 * @public
 */
export interface INormalisedSpec {
    /** The patched copy. */
    readonly spec: SpecDocument;
    /** Things worth telling the user about, such as schemas that were left alone. */
    readonly warnings: readonly string[];
}

/**
 * The methods whose bodies `requireBodies` marks as required.
 *
 * @internal
 */
const BODY_METHODS: readonly THttpMethod[] = ['POST', 'PUT', 'PATCH'];

/**
 * Matches a pointer to a named schema in either specification family.
 *
 * @internal
 */
const SCHEMA_POINTER = /^#\/(?:components\/schemas|definitions)\/(?<name>[^/]+)$/u;

/**
 * Splits an identifier or phrase into words, on separators and on lower-to-upper case changes.
 *
 * @param text - The text to split.
 * @returns The non-empty words.
 *
 * @internal
 */
export function splitWords(text: string): string[] {
    return text.split(/[^A-Za-z0-9]+|(?<=[a-z0-9])(?=[A-Z])/u).filter((word) => word.length > 0);
}

/**
 * Turns an identifier or phrase into camelCase: `list_users` becomes `listUsers`.
 *
 * @param text - The text to convert.
 * @returns The camelCase identifier; prefixed with `op` when it would start with a digit.
 *
 * @internal
 */
export function toCamelCase(text: string): string {
    const camel = splitWords(text)
        .map((word, index) => {
            const lower = word.toLowerCase();
            return index === 0 ? lower : capitalised(lower);
        })
        .join('');
    return /^[0-9]/u.test(camel) ? `op${camel}` : camel;
}

/**
 * Applies every patch to a copy of the document.
 *
 * @remarks
 * 64-bit integers are typed and returned as `number`. `JSON.parse` rounds those beyond
 * `Number.MAX_SAFE_INTEGER`, so their last digits cannot be compared. Text that would close a
 * comment is escaped, query styles that cannot be sent become `form`, and path parameters that
 * the document does not describe are declared as text. What the client cannot send is left out.
 * Streams are taken out of the answers and noted on their operation, for the typed client to read.
 *
 * @param input - The bundled document; it is not modified.
 * @param version - The specification family.
 * @param options - Which optional patches to apply.
 * @returns The patched copy and any warnings.
 *
 * @public
 */
export function normaliseSpec(
    input: TJsonObject,
    version: TSpecVersion,
    options: INormaliseOptions,
): INormalisedSpec {
    const spec = new SpecDocument(structuredClone(input), version);
    const { document } = spec;
    const warnings: string[] = [];
    restoreSecuritySchemes(document, version);
    inlinePathItemRefs(document);
    inlineMediaTypeRefs(document);
    dropTraceOperations(document, warnings);
    dropOtherMethods(document, warnings);
    dropQueryStrings(document, warnings);
    declarePathParameters(document, version, warnings);
    canonicaliseOperationIds(document, warnings);
    patchQueryStyles(document, version, warnings);
    patchSchemas(document, warnings);
    if (options.requireBodies) {
        requireBodies(document, version);
    }
    if (options.requireResponseFields) {
        requireResponseFields(document, warnings);
    }
    if (version === '2.0') {
        describeForms(document);
    } else {
        describeFiles(document);
    }
    // Last, because the schema of a stream then no longer counts as that of a response.
    moveStreams(document, version);
    return { spec, warnings };
}

/**
 * Reads the schema name a hoisted security scheme points at.
 *
 * @param scheme - A security scheme entry, possibly a `$ref` to the schema map.
 * @returns The referenced schema's name, or `undefined` when the entry is not such a reference.
 */
function hoistedSchemaName(scheme: unknown): string | undefined {
    const reference = isRecord(scheme) ? scheme['$ref'] : undefined;
    const target = typeof reference === 'string' ? SCHEMA_POINTER.exec(reference) : null;
    return target?.groups?.['name'];
}

/**
 * Puts security schemes back where they belong. The bundler hoists externally referenced ones
 * into the schema map and leaves a `$ref` behind.
 *
 * @param document - The document, changed in place.
 * @param version - The specification family.
 */
function restoreSecuritySchemes(document: TJsonObject, version: TSpecVersion): void {
    const components = childRecord(document, 'components');
    const schemes =
        version === '2.0'
            ? childRecord(document, 'securityDefinitions')
            : components && childRecord(components, 'securitySchemes');
    const schemas =
        version === '2.0'
            ? childRecord(document, 'definitions')
            : components && childRecord(components, 'schemas');
    if (!schemes || !schemas) {
        return;
    }
    for (const [name, scheme] of Object.entries(schemes)) {
        const schemaName = hoistedSchemaName(scheme);
        if (schemaName !== undefined && Object.hasOwn(schemas, schemaName)) {
            setOwn(schemes, name, schemas[schemaName]);
            // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- removing a hoisted entry
            delete schemas[schemaName];
        }
    }
}

/**
 * Removes `TRACE` operations, which `fetch` refuses to send, so that one of them does not stop the
 * rest of the API from being generated.
 *
 * @param document - The document, changed in place.
 * @param warnings - Receives a warning for each one.
 */
function dropTraceOperations(document: TJsonObject, warnings: string[]): void {
    for (const [path, pathItem] of Object.entries(childRecord(document, 'paths') ?? {})) {
        if (isRecord(pathItem) && pathItem['trace'] !== undefined) {
            delete pathItem['trace'];
            warnings.push(`TRACE ${path} is left out: fetch cannot send TRACE requests.`);
        }
    }
}

/** Matches a parameter in a path. The style marks of `{;id*}` are not part of its name. */
const PATH_PARAMETER = /\{[.;]?(?<name>[^{}?+*=/.;][^{}?+*=/;]*)\*?\}/gu;

/**
 * Declares the parameters that a path has but its operations do not describe. Without that, the
 * client has no way to fill them in, and the generated tests do not compile.
 *
 * @param document - The document, changed in place.
 * @param version - The specification family. Swagger 2.0 has the type on the parameter itself.
 * @param warnings - Receives a warning for each operation that lacks one.
 */
function declarePathParameters(
    document: TJsonObject,
    version: TSpecVersion,
    warnings: string[],
): void {
    const type = version === '2.0' ? { type: 'string' } : { schema: { type: 'string' } };
    forEachOperation(document, (path, method, pathItem, operation) => {
        const declared = new Set(
            parametersOf(document, pathItem, operation)
                .filter((parameter) => parameter['in'] === 'path')
                .map((parameter) => parameter['name']),
        );
        const missing = [
            ...new Set([...path.matchAll(PATH_PARAMETER)].map((match) => match.groups?.['name'])),
        ].filter((name) => name !== undefined && !declared.has(name));
        if (missing.length === 0) {
            return;
        }
        const { parameters } = operation;
        const own = arrayOf(parameters);
        operation['parameters'] = [
            ...own,
            ...missing.map((name) => ({ name, in: 'path', required: true, ...type })),
        ];
        warnings.push(
            `${method} ${path} does not describe ${missing.map((name) => `"${String(name)}"`).join(' and ')}, so any text is accepted there. Add it to "parameters" in the schema, with "in: path".`,
        );
    });
}

/**
 * The members of a typed client that no operation may be named after, or it would hide them.
 *
 * @internal
 */
const RESERVED_IDS: readonly string[] = ['endpoint'];

/**
 * Builds an operation id from the method and path, such as `deleteUsersById`.
 *
 * @param method - The HTTP method.
 * @param path - The path pattern.
 * @returns A camelCase identifier.
 */
function idFromRoute(method: THttpMethod, path: string): string {
    const segments = path
        .split('/')
        .filter((segment) => segment.length > 0)
        .map((segment) => (segment.startsWith('{') ? `by ${segment.slice(1, -1)}` : segment));
    return toCamelCase([method.toLowerCase(), ...segments].join(' '));
}

/**
 * Gives every operation a unique camelCase `operationId`, keeping the original in
 * `x-original-operation-id`, so that hey-api's generated names are predictable.
 *
 * @param document - The document, changed in place.
 * @param warnings - Receives a warning for each id that had to be made unique.
 */
function canonicaliseOperationIds(document: TJsonObject, warnings: string[]): void {
    const used = new Set(RESERVED_IDS);
    forEachOperation(document, (path, method, _pathItem, operation) => {
        const original = operation['operationId'];
        const wanted =
            typeof original === 'string' && splitWords(original).length > 0
                ? toCamelCase(original)
                : idFromRoute(method, path);
        const id = uniqueName(wanted, (name) => used.has(name));
        if (id !== wanted) {
            const reason = RESERVED_IDS.includes(wanted) ? 'reserved' : 'used twice';
            warnings.push(
                `Operation id "${wanted}" is ${reason}; ${method} ${path} is now "${id}".`,
            );
        }
        used.add(id);
        if (typeof original === 'string' && original !== id) {
            operation['x-original-operation-id'] = original;
        }
        operation['operationId'] = id;
    });
}

/**
 * Marks bodies of POST, PUT and PATCH as required where the spec does not say.
 *
 * @param document - The document, changed in place.
 * @param version - The specification family.
 */
function requireBodies(document: TJsonObject, version: TSpecVersion): void {
    forEachOperation(document, (_path, method, pathItem, operation) => {
        if (!BODY_METHODS.includes(method)) {
            return;
        }
        const bodies =
            version === '2.0'
                ? parametersOf(document, pathItem, operation).filter(
                      (parameter) => parameter['in'] === 'body',
                  )
                : [followRef(document, operation['requestBody'])];
        for (const body of bodies) {
            if (isRecord(body) && body['required'] === undefined) {
                body['required'] = true;
            }
        }
    });
}

/**
 * Collects the pointer of every `$ref` in a node, following references transitively.
 *
 * @param document - The whole document.
 * @param node - The node to start from.
 * @param seen - The pointers already visited, extended in place.
 */
function collectPointers(document: TJsonObject, node: unknown, seen: Set<string>): void {
    if (Array.isArray(node)) {
        node.forEach((item: unknown) => {
            collectPointers(document, item, seen);
        });
    } else if (isRecord(node)) {
        const reference = node['$ref'];
        if (typeof reference === 'string' && !seen.has(reference)) {
            seen.add(reference);
            collectPointers(document, resolvePointer(document, reference), seen);
        }
        Object.values(node).forEach((child) => {
            collectPointers(document, child, seen);
        });
    }
}

/**
 * Marks every declared property of an object schema, and of the schemas nested in it, as
 * required. References are not followed: named schemas are handled on their own.
 *
 * @param schema - The schema, changed in place.
 */
function requireAllProperties(schema: unknown): void {
    if (!isRecord(schema)) {
        return;
    }
    const properties = childRecord(schema, 'properties');
    if (properties) {
        schema['required'] = Object.keys(properties);
        Object.values(properties).forEach(requireAllProperties);
    }
    requireAllProperties(schema['items']);
    requireAllProperties(schema['additionalProperties']);
    for (const key of ['allOf', 'anyOf', 'oneOf']) {
        const alternatives = schema[key];
        if (Array.isArray(alternatives)) {
            alternatives.forEach(requireAllProperties);
        }
    }
}

/**
 * Makes every declared property of schemas that only responses use required. Schemas that
 * requests use too are left alone, because a required response field would also become a
 * required request field.
 *
 * @param document - The document, changed in place.
 * @param warnings - Receives one warning naming the schemas that were left alone.
 */
function requireResponseFields(document: TJsonObject, warnings: string[]): void {
    const requestPointers = new Set<string>();
    const responsePointers = new Set<string>();
    const inlineSchemas: unknown[] = [];
    forEachOperation(document, (_path, _method, pathItem, operation) => {
        const { responses, ...request } = operation;
        collectPointers(document, [request, pathItem['parameters']], requestPointers);
        collectPointers(document, responses, responsePointers);
        for (const response of Object.values(childRecord(operation, 'responses') ?? {})) {
            const resolved = followRef(document, response);
            if (!isRecord(resolved)) {
                continue;
            }
            inlineSchemas.push(resolved['schema']);
            Object.values(childRecord(resolved, 'content') ?? {}).forEach((media) => {
                inlineSchemas.push(isRecord(media) ? media['schema'] : undefined);
            });
        }
    });
    inlineSchemas.forEach(requireAllProperties);
    const shared: string[] = [];
    for (const pointer of responsePointers) {
        const name = SCHEMA_POINTER.exec(pointer)?.groups?.['name'];
        if (name === undefined) {
            continue;
        }
        if (requestPointers.has(pointer)) {
            shared.push(name);
        } else {
            requireAllProperties(resolvePointer(document, pointer));
        }
    }
    if (shared.length > 0) {
        warnings.push(
            `requireResponseFields left schemas used by both requests and responses unchanged: ${shared.join(', ')}.`,
        );
    }
}
