// One OpenAPI or Swagger document, and what the versions of the specification write differently.

import { uniqueName, withoutTrailingSlashes } from '../../../lib/values/index.ts';
import { HTTP_METHODS, type THttpMethod } from '../../types/index.ts';
import type { TSpecVersion } from '../spec/detect-version.ts';
import {
    childRecord,
    followRef,
    isRecord,
    ownValue,
    resolvePointer,
    setOwn,
    type TJsonObject,
} from '../spec/json.ts';
import { SchemaReader } from './SchemaReader.ts';

/** The HTTP methods that can appear as keys of a path item. */
const PATH_ITEM_METHODS = HTTP_METHODS.map((method) => ({
    method,
    key: method.toLowerCase(),
}));

/**
 * Called for an operation with its path, its method, the resolved path item and the operation.
 *
 * @internal
 */
type TOperationVisitor = (
    path: string,
    method: THttpMethod,
    pathItem: TJsonObject,
    operation: TJsonObject,
) => void;

/**
 * Reads a child object, and adds an empty one when there is none.
 *
 * @param parent - The object to read from.
 * @param key - The child key.
 * @returns The child object.
 */
function childOf(parent: TJsonObject, key: string): TJsonObject {
    const child = childRecord(parent, key) ?? {};
    parent[key] = child;
    return child;
}

/**
 * A document with the version that it is written in, so that nothing else has to know where each
 * version keeps its schemas, security schemes, parameters and address.
 *
 * @internal
 */
export class SpecDocument {
    /** The document itself. Patches change it in place. */
    public readonly document: TJsonObject;
    /** Whether it is Swagger 2.0, which writes bodies, forms and types in other places. */
    public readonly isSwagger: boolean;
    /** Reads the schemas of the document. */
    public readonly schemas: SchemaReader;

    /**
     * Wraps a document.
     *
     * @param document - The document.
     * @param version - The specification family.
     */
    public constructor(document: TJsonObject, version: TSpecVersion) {
        this.document = document;
        this.isSwagger = version === '2.0';
        this.schemas = new SchemaReader(document);
    }

    /**
     * Follows a reference.
     *
     * @param node - Any part of the document.
     * @returns What it refers to, or the node itself when it is not a reference.
     */
    public follow(node: unknown): unknown {
        return followRef(this.document, node);
    }

    /**
     * Finds the schemas that have a name.
     *
     * @returns The schemas by name, or `undefined` when the document has no place for them.
     */
    public namedSchemas(): TJsonObject | undefined {
        return this.#shared('definitions', 'schemas');
    }

    /**
     * Adds a schema for others to refer to.
     *
     * @param wanted - The name for it, which gets a number when another schema has it.
     * @param schema - The schema.
     * @returns The name that it got.
     */
    public addSchema(wanted: string, schema: unknown): string {
        const schemas = this.isSwagger
            ? childOf(this.document, 'definitions')
            : childOf(childOf(this.document, 'components'), 'schemas');
        const name = uniqueName(wanted, (taken) => Object.hasOwn(schemas, taken));
        setOwn(schemas, name, schema);
        return name;
    }

    /**
     * Finds the definitions of the security schemes.
     *
     * @returns The definitions by name, or `undefined` when there are none.
     */
    public securityDefinitions(): TJsonObject | undefined {
        return this.#shared('securityDefinitions', 'securitySchemes');
    }

    /**
     * Calls `visit` for every operation, in document order. Path items that are references are
     * resolved first.
     *
     * @param visit - Called with the path, method, resolved path item and operation.
     */
    public forEachOperation(visit: TOperationVisitor): void {
        for (const [path, rawItem] of Object.entries(childRecord(this.document, 'paths') ?? {})) {
            const pathItem = isRecord(rawItem) ? this.resolvePathItem(rawItem) : undefined;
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
     * Reads the parameters declared on a path item and an operation, with references followed.
     *
     * @param pathItem - The path item.
     * @param operation - The operation.
     * @returns The parameter objects.
     */
    public parametersOf(pathItem: TJsonObject, operation: TJsonObject): TJsonObject[] {
        return [pathItem['parameters'], operation['parameters']].flatMap((list: unknown) =>
            Array.isArray(list)
                ? list.map((entry: unknown) => this.follow(entry)).filter(isRecord)
                : [],
        );
    }

    /**
     * Resolves a path item that is a `$ref` (allowed since OpenAPI 3.1), following chains of
     * references. Sibling keys of the `$ref` override the target's, as the specification says.
     *
     * @param pathItem - The path item, which may be `{ $ref: "#/..." }`.
     * @returns The item itself when it has no `$ref`; otherwise a shallow merge of the target (which
     *   shares its operation objects) and the siblings. `undefined` when the reference does not
     *   resolve to an object or the chain loops.
     */
    public resolvePathItem(pathItem: TJsonObject): TJsonObject | undefined {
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
            const target = resolvePointer(this.document, reference);
            if (!isRecord(target)) {
                return undefined;
            }
            current = target;
        }
        return seen.size === 0 ? pathItem : { ...current, ...overrides };
    }

    /**
     * Finds the API's base URL: the first server (3.x) or host and base path (2.0).
     *
     * @returns An absolute URL without a trailing slash, or `undefined` when the document has none.
     */
    public baseUrl(): string | undefined {
        const url = this.isSwagger ? this.#swaggerBaseUrl() : this.#openApiBaseUrl();
        return url !== undefined && /^https?:\/\//u.test(url)
            ? withoutTrailingSlashes(url.replace(/^(https?:\/\/)[^/?#]*@/u, '$1'))
            : undefined;
    }

    /**
     * Finds the parts that a document declares once, to be referred to by name.
     *
     * @param swaggerKey - The key that holds them in Swagger 2.0.
     * @param key - The key that holds them among the components of OpenAPI 3.
     * @returns The parts by name, or `undefined` when there are none.
     */
    #shared(swaggerKey: string, key: string): TJsonObject | undefined {
        return this.isSwagger
            ? childRecord(this.document, swaggerKey)
            : childRecord(childRecord(this.document, 'components') ?? {}, key);
    }

    /**
     * Builds the base URL of a Swagger 2.0 document.
     *
     * @returns The URL, or `undefined` without a `host`.
     */
    #swaggerBaseUrl(): string | undefined {
        const { host, schemes, basePath } = this.document;
        if (typeof host !== 'string') {
            return undefined;
        }
        const scheme =
            Array.isArray(schemes) && typeof schemes[0] === 'string' ? schemes[0] : 'http';
        return `${scheme}://${host}${typeof basePath === 'string' ? basePath : ''}`;
    }

    /**
     * Builds the base URL from the first server of an OpenAPI 3.x document.
     *
     * @returns The URL with variables replaced by their defaults, or `undefined` without servers.
     */
    #openApiBaseUrl(): string | undefined {
        const { servers } = this.document;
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
}
