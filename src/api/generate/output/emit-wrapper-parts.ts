// Renders the pieces of the wrapper file that do not depend on its overall layout: the imports,
// the `sdk` member and the endpoints.

import { listOf } from '../../../lib/values/index.ts';
import type { IEndpointInfo } from '../analyse/endpoints.ts';
import type { IOperationInfo } from '../analyse/operations/index.ts';
import { localOf } from './emit-resources.ts';
import { operationTypeNames } from './emit-text.ts';
import { keyOf, literal, quote } from '../../../generate/index.ts';

/**
 * The generated names `renderWrapper` imports.
 *
 * @internal
 */
export interface IImportNames {
    /** Type names from `types.gen.ts`. */
    readonly typeNames: Set<string>;
    /** Response schema names from `zod.gen.ts`. */
    readonly zodNames: Set<string>;
    /** Whether some operation has no generated schema, so the file needs `z.unknown()`. */
    readonly needsZod: boolean;
}

/**
 * Works out which generated types and Zod schemas the wrapper imports.
 *
 * @param operations - Every operation of the API.
 * @param exported - The names the generated code exports.
 * @returns The type names, Zod schema names and whether `zod` itself is needed.
 *
 * @internal
 */
export function collectImportNames(
    operations: readonly IOperationInfo[],
    exported: ReadonlySet<string>,
): IImportNames {
    const typeNames = new Set<string>();
    const zodNames = new Set<string>();
    let needsZod = false;
    for (const operation of operations) {
        const names = operationTypeNames(operation.id, exported);
        typeNames.add(names.request);
        if (exported.has(names.response)) {
            typeNames.add(names.response);
        }
        if (exported.has(names.responseSchema)) {
            zodNames.add(names.responseSchema);
        } else {
            needsZod = true;
        }
        const { type, schema } = streamNames(operation, exported) ?? {};
        if (type !== undefined) {
            typeNames.add(type);
        }
        if (schema !== undefined) {
            zodNames.add(schema);
        } else if (operation.stream !== undefined) {
            needsZod = true;
        }
    }
    return { typeNames, zodNames, needsZod };
}

/**
 * Finds what hey-api exports for the items of an operation's stream.
 *
 * @param operation - The operation.
 * @param exported - The names hey-api exports.
 * @returns The names of the type and the schema, each only when there is one, or `undefined` when the
 *   operation does not stream.
 */
function streamNames(
    operation: IOperationInfo,
    exported: ReadonlySet<string>,
): { readonly type: string | undefined; readonly schema: string | undefined } | undefined {
    if (operation.stream === undefined) {
        return undefined;
    }
    const { schemaName = '' } = operation.stream;
    const known = (name: string): string | undefined => (exported.has(name) ? name : undefined);
    return { type: known(`T${schemaName}`), schema: known(`z${schemaName}`) };
}

/**
 * Renders what the types of an operation say about its stream.
 *
 * @param operation - The operation.
 * @param local - The local name of each imported type.
 * @param exported - The names hey-api exports.
 * @returns The member, or nothing when the operation does not stream.
 *
 * @internal
 */
export function streamTypeOf(
    operation: IOperationInfo,
    local: ReadonlyMap<string, string>,
    exported: ReadonlySet<string>,
): string {
    const { stream } = operation;
    if (stream === undefined) {
        return '';
    }
    const type = streamNames(operation, exported)?.type;
    const item = type === undefined ? 'unknown' : localOf(local, type);
    return `; stream: { item: ${item}; isOnly: ${String(stream.isOnly)} }`;
}

/**
 * Renders what the metadata of an operation says about its stream.
 *
 * @param operation - The operation.
 * @param exported - The names hey-api exports.
 * @returns The member, or nothing when the operation does not stream.
 *
 * @internal
 */
export function streamMetaOf(operation: IOperationInfo, exported: ReadonlySet<string>): string {
    const { stream } = operation;
    if (stream === undefined) {
        return '';
    }
    const { type, isText, isOnly } = stream;
    const flags = `${isText ? 'isText: true, ' : ''}${isOnly ? 'isOnly: true, ' : ''}`;
    const item = streamNames(operation, exported)?.schema ?? 'z.unknown()';
    return `, stream: { type: ${quote(type)}, ${flags}item: ${item} }`;
}

/**
 * Renders the import lines of the wrapper.
 *
 * @param names - The generated names to import.
 * @param hasCrud - Whether any resource group exists, so `TCrudShapes` is imported.
 * @param hasAuth - Whether any operation needs a security scheme.
 * @param importList - The rendered `types.gen.ts` import specifiers.
 * @returns The import lines.
 *
 * @internal
 */
export function renderWrapperImports(
    names: IImportNames,
    hasCrud: boolean,
    hasAuth: boolean,
    importList: string,
): string[] {
    return [
        names.needsZod ? "import * as z from 'zod';" : undefined,
        `import type { IApiDefinition${hasCrud ? ', TCrudShapes' : ''} } from 'pw-booty-strap/api';`,
        hasAuth ? "import { AUTH } from './auth.js';" : undefined,
        "import * as SDK from './generated/sdk.gen.js';",
        `import type { ${importList} } from './generated/types.gen.js';`,
        names.zodNames.size > 0
            ? `import { ${[...names.zodNames].sort().join(', ')} } from './generated/zod.gen.js';`
            : undefined,
    ].filter((line): line is string => line !== undefined);
}

/**
 * Renders the `sdk` member of the API definition.
 *
 * @param operations - Every operation of the API.
 * @param sdkNames - The SDK function name of each operation id, when it differs.
 * @returns The member's lines.
 *
 * @internal
 */
export function renderSdkMembers(
    operations: readonly IOperationInfo[],
    sdkNames: ReadonlyMap<string, string> | undefined,
): string[] {
    const renamed = operations.filter(
        (operation) => (sdkNames?.get(operation.id) ?? operation.id) !== operation.id,
    );
    return renamed.length === 0
        ? ['    sdk: SDK,']
        : [
              '    sdk: {',
              ...operations.map(
                  (operation) =>
                      `        ${keyOf(operation.id)}: SDK.${sdkNames?.get(operation.id) ?? operation.id},`,
              ),
              '    },',
          ];
}

/**
 * Renders the `ENDPOINTS` constant, whose type also describes the endpoints to the compiler, so
 * the two cannot disagree.
 *
 * @param slug - The API's slug.
 * @param endpoints - The API's endpoints.
 * @returns The constant's lines.
 *
 * @internal
 */
export function renderEndpoints(slug: string, endpoints: readonly IEndpointInfo[]): string[] {
    return [
        `/** The endpoints of the ${slug} API: the operations behind each HTTP method. */`,
        'const ENDPOINTS = {',
        ...endpoints.map(({ path, methods, list }) => {
            const members = [...methods].map(([method, { collection, item }]) => {
                const forms = listOf(
                    collection !== undefined && `collection: ${quote(collection.id)}`,
                    item !== undefined && `item: ${quote(item.id)}`,
                );
                return `${method}: { ${forms.join(', ')} }`;
            });
            const described = list === undefined ? '' : `, list: ${literal(list)}`;
            return `    ${quote(path)}: { methods: { ${members.join(', ')} }${described} },`;
        }),
        '} as const;',
        '',
    ];
}
