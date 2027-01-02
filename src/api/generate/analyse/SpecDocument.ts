// One OpenAPI or Swagger document, and what the versions of the specification write differently.

import { withoutTrailingSlashes } from '../../../lib/values/index.ts';
import type { THttpMethod } from '../../types/index.ts';
import type { TSpecVersion } from '../spec/detect-version.ts';
import { childRecord, followRef, isRecord, ownValue, type TJsonObject } from '../spec/json.ts';
import { forEachOperation, parametersOf } from './operations/index.ts';
import { SchemaReader } from './SchemaReader.ts';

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
        forEachOperation(this.document, visit);
    }

    /**
     * Reads the parameters declared on a path item and an operation, with references followed.
     *
     * @param pathItem - The path item.
     * @param operation - The operation.
     * @returns The parameter objects.
     */
    public parametersOf(pathItem: TJsonObject, operation: TJsonObject): TJsonObject[] {
        return parametersOf(this.document, pathItem, operation);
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
