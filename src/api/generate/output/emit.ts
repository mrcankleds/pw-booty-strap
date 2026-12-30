// Renders the files that wrap hey-api's output: the per-API wrapper, `auth.ts` and the
// registry. Everything here is a pure function from data to text.

import type { TCleanUpSetting, TFilterMode, TSecurityScheme } from '../../types/index.ts';
import type { IEndpointInfo } from '../analyse/endpoints.ts';
import type { IOperationInfo } from '../analyse/operations/index.ts';
import type { IResourceGroup } from '../analyse/resources.ts';
import { apiConstantOf, operationTypeNames, pascalCase, unionOf, upperSnake } from './emit-text.ts';
import { declaredByResource, localNamesOf, localOf, renderResource } from './emit-resources.ts';
import {
    collectImportNames,
    renderEndpoints,
    renderSdkMembers,
    renderWrapperImports,
    streamMetaOf,
    streamTypeOf,
} from './emit-wrapper-parts.ts';
import { GENERATED_MARKER, keyOf, literal, quote } from '../../../generate/index.ts';

/**
 * What the wrapper of one API is rendered from.
 *
 * @public
 */
export interface IWrapperInput {
    /** The API's slug. */
    readonly slug: string;
    /** The base URL to emit. */
    readonly baseUrl: string;
    /** Every operation, in document order. */
    readonly operations: readonly IOperationInfo[];
    /** The operations grouped into resources. */
    readonly groups: readonly IResourceGroup[];
    /** The operations grouped into endpoints. */
    readonly endpoints: readonly IEndpointInfo[];
    /** How `filterBy` finds its matches unless a page or a call says otherwise. */
    readonly filter: TFilterMode;
    /** Whether an `ApiError`'s message shows the response body. Left out of the file when off. */
    readonly includeErrorBody?: boolean;
    /** `false` when clean-up leaves this API alone. Left out of the file otherwise. */
    readonly cleanUp?: false | undefined;
    /** Every name exported by hey-api's `types.gen.ts` and `zod.gen.ts`. */
    readonly generatedExports: ReadonlySet<string>;
    /**
     * The `sdk.gen.ts` export behind each operation id, from {@link resolveSdkNames}. Operations
     * that are missing from it are taken to be exported under their own id.
     */
    readonly sdkNames?: ReadonlyMap<string, string>;
    /** How each security scheme sends its credential. Emitted for the schemes in use. */
    readonly securitySchemes?: Readonly<Record<string, TSecurityScheme>>;
}

/**
 * Maps each operation id to the name hey-api exports its SDK function under, and checks that
 * the two sides agree.
 *
 * @remarks
 * Operation ids are camelCase and alphanumeric, so hey-api either keeps one as it is or, when
 * it is a reserved word such as `delete` or `class`, appends an underscore (`delete_`). Rather
 * than mirror its reserved-word list, the name is read from what it actually exported.
 *
 * @param operations - Every operation of the API.
 * @param sdkExports - The functions exported by `sdk.gen.ts`.
 * @returns The SDK export name by operation id.
 * @throws An `Error` listing every operation without an SDK function and every SDK function
 *   without an operation.
 *
 * @public
 */
export function resolveSdkNames(
    operations: readonly IOperationInfo[],
    sdkExports: ReadonlySet<string>,
): Map<string, string> {
    const names = new Map<string, string>();
    const missing: string[] = [];
    for (const { id } of operations) {
        const name = [id, `${id}_`].find((candidate) => sdkExports.has(candidate));
        if (name === undefined) {
            missing.push(id);
        } else {
            names.set(id, name);
        }
    }
    const claimed = new Set(names.values());
    const extra = [...sdkExports].filter((name) => !claimed.has(name));
    if (missing.length > 0 || extra.length > 0) {
        throw new Error(
            [
                'The generated SDK and the wrapper disagree about the operations.',
                missing.length > 0
                    ? `Operations with no SDK function: ${missing.join(', ')}.`
                    : undefined,
                extra.length > 0
                    ? `SDK functions with no operation: ${extra.join(', ')}.`
                    : undefined,
            ]
                .filter((line): line is string => line !== undefined)
                .join(' '),
        );
    }
    return names;
}

/**
 * Renders `<output>/<slug>/index.ts`: the operation types, the resource aliases, the
 * endpoints and the API definition.
 *
 * @param input - What to render from.
 * @returns The file content.
 *
 * @public
 */
export function renderWrapper(input: IWrapperInput): string {
    const { slug, operations, groups, generatedExports: exported } = input;
    const names = collectImportNames(operations, exported);
    const { typeNames, zodNames } = names;
    const used = new Set(operations.flatMap((operation) => operation.security.flat()));
    const hasAuth = used.size > 0;
    const schemesInUse = Object.entries(input.securitySchemes ?? {}).filter(([name]) =>
        used.has(name),
    );
    const operationsName = `I${pascalCase(slug)}Operations`;
    const constant = apiConstantOf(slug);
    const declared = new Set([
        'IApiDefinition',
        'TCrudShapes',
        'SDK',
        'AUTH',
        'z',
        operationsName,
        'ENDPOINTS',
        constant,
        ...zodNames,
        ...groups.flatMap(declaredByResource),
    ]);
    const local = localNamesOf([...typeNames].sort(), declared);
    const importList = [...local]
        .map(([name, alias]) => (name === alias ? name : `${name} as ${alias}`))
        .join(', ');
    const imports = renderWrapperImports(names, groups.length > 0, hasAuth, importList);

    const interfaceBody = operations.map((operation) => {
        const types = operationTypeNames(operation.id, exported);
        const response = exported.has(types.response) ? localOf(local, types.response) : 'unknown';
        return `    ${keyOf(operation.id)}: { request: ${localOf(local, types.request)}; response: ${response}; security: ${unionOf([...new Set(operation.security.flat())])}${streamTypeOf(operation, local, exported)} };`;
    });
    const metaBody = operations.map((operation) => {
        const { responseSchema } = operationTypeNames(operation.id, exported);
        const schema = exported.has(responseSchema) ? responseSchema : 'z.unknown()';
        const security = literal(operation.security);
        return `        ${keyOf(operation.id)}: { method: ${quote(operation.method)}, path: ${quote(operation.path)}, security: ${security}, ${operation.hasBody ? 'hasBody: true, ' : ''}response: ${schema}${streamMetaOf(operation, exported)} },`;
    });
    const sdkMembers = renderSdkMembers(operations, input.sdkNames);

    return [
        GENERATED_MARKER,
        '// Regenerate with `pw-booty-strap generate-api`.',
        '',
        ...imports,
        '',
        `/** Every operation of the ${slug} API: inputs, successful response and security schemes. */`,
        `export interface ${operationsName} {`,
        ...interfaceBody,
        '}',
        '',
        ...groups.flatMap((group) => [renderResource(group, exported, local), '']),
        ...renderEndpoints(slug, input.endpoints),
        `/** The ${slug} API: pass it to a page as \`{ api: ${constant} }\`, or use the slug \`'${slug}'\`. */`,
        `export const ${constant}: IApiDefinition<${quote(slug)}, ${operationsName}, typeof ENDPOINTS, ${quote(input.filter)}> = {`,
        `    slug: ${quote(slug)},`,
        `    baseUrl: ${quote(input.baseUrl)},`,
        ...sdkMembers,
        '    operations: {',
        ...metaBody,
        '    },',
        '    endpoints: ENDPOINTS,',
        `    filter: ${quote(input.filter)},`,
        ...(input.includeErrorBody === true ? ['    includeErrorBody: true,'] : []),
        ...(input.cleanUp === false ? ['    cleanUp: false,'] : []),
        `    auth: ${hasAuth ? 'AUTH' : '{}'},`,
        ...(schemesInUse.length > 0
            ? [`    securitySchemes: ${literal(Object.fromEntries(schemesInUse))},`]
            : []),
        '};',
        '',
    ].join('\n');
}

/**
 * Names the variable read by one security scheme in the generated auth file.
 *
 * @param slug - The API's slug.
 * @param scheme - The scheme's name.
 * @returns The environment variable name.
 * @internal
 */
export function authVariable(slug: string, scheme: string): string {
    return `${upperSnake(slug)}_${upperSnake(scheme)}`;
}

/**
 * Renders `tests/api/<slug>/auth.ts`, created once for the user to fill in.
 *
 * @param slug - The API's slug.
 * @param schemes - Every security scheme name that some operation needs.
 * @param securitySchemes - How each scheme sends its credential. Bearer, OAuth 2.0 and OpenID
 *   Connect schemes ask the current identity for its token for this API first, then the environment.
 * @returns The file content.
 * @throws An `Error` when two schemes map to the same environment variable.
 *
 * @public
 */
export function renderAuth(
    slug: string,
    schemes: readonly string[],
    securitySchemes: Readonly<Record<string, TSecurityScheme>> = {},
): string {
    const union = unionOf(schemes);
    const variableOf = (scheme: string): string => authVariable(slug, scheme);
    const owners = new Map<string, string>();
    for (const scheme of schemes) {
        const name = variableOf(scheme);
        const owner = owners.get(name);
        if (owner !== undefined && owner !== scheme) {
            throw new Error(
                `The security schemes "${owner}" and "${scheme}" both map to the environment variable ${name}. Rename one of them in the spec.`,
            );
        }
        owners.set(name, scheme);
    }
    const entries = schemes.map((scheme) => {
        const variable = `process.env['${variableOf(scheme)}']`;
        const definition = Object.hasOwn(securitySchemes, scheme)
            ? securitySchemes[scheme]
            : undefined;
        const isToken =
            definition !== undefined &&
            (definition.type === 'oauth2' ||
                definition.type === 'openIdConnect' ||
                (definition.type === 'http' && definition.scheme === 'bearer'));
        return isToken
            ? `    ${keyOf(scheme)}: async ({ identity }) =>\n        (await tokenFor(identity, ${quote(slug)})) ?? ${variable} ?? '',`
            : `    ${keyOf(scheme)}: () => ${variable} ?? '',`;
    });
    const usesTokens = entries.some((entry) => entry.includes('tokenFor('));
    return [
        '// Created once by pw-booty-strap. It is yours to edit and is never overwritten.',
        "// Each value returns a credential: an API key, a bearer token, or 'user:password' for basic auth.",
        usesTokens
            ? "import { tokenFor, type TApiAuth } from 'pw-booty-strap/api';"
            : "import type { TApiAuth } from 'pw-booty-strap/api';",
        '',
        `/** Credentials for the ${slug} API, one per security scheme in its spec. */`,
        `export const AUTH: TApiAuth<${union}> = {`,
        ...entries,
        '};',
        '',
    ].join('\n');
}

/**
 * Renders `<output>/index.ts`: the registry of every API, plus the typed `test` and `expect`.
 *
 * @param slugs - The configured API slugs.
 * @param identitiesImport - The import path of the file that exports `IDENTITIES`, relative to
 *   the registry, starting with `./` or `../` and ending in `.js`. Leave it out when the project
 *   has none.
 * @param cleanUp - The `cleanUp` setting. Left out of the file when it is off.
 * @returns The file content.
 *
 * @public
 */
export function renderRegistry(
    slugs: readonly string[],
    identitiesImport?: string,
    cleanUp: TCleanUpSetting = false,
): string {
    const options = [
        ...(identitiesImport === undefined ? [] : ['identities: IDENTITIES']),
        ...(cleanUp === false ? [] : [`cleanUp: ${literal(cleanUp)}`]),
    ];
    return [
        GENERATED_MARKER,
        '// Regenerate with `pw-booty-strap generate-api`.',
        "import { createApiTest } from 'pw-booty-strap/api';",
        ...slugs.map((slug) => `import { ${apiConstantOf(slug)} } from './${slug}/index.js';`),
        ...(identitiesImport === undefined
            ? []
            : [`import { IDENTITIES } from ${quote(identitiesImport)};`]),
        '',
        "declare module 'pw-booty-strap/api' {",
        '    /** Registers every generated API by slug. */',
        '    interface IApiRegistry {',
        ...slugs.map((slug) => `        ${slug}: typeof ${apiConstantOf(slug)};`),
        '    }',
        '}',
        '',
        '/** Every generated API by slug. */',
        `export const REGISTRY = { ${slugs.map((slug) => `${slug}: ${apiConstantOf(slug)}`).join(', ')} } as const;`,
        '',
        '/** `test` with the `api` fixture, and `expect`. */',
        `export const { test, expect } = createApiTest(REGISTRY${options.length === 0 ? '' : `, { ${options.join(', ')} }`});`,
        '',
    ].join('\n');
}

/**
 * Renders `<output>/clean-up.ts`, which the `clean-up` command runs. Its name keeps it out of
 * ordinary runs.
 *
 * @returns The file content.
 *
 * @internal
 */
export function renderCleanUp(): string {
    return [
        GENERATED_MARKER,
        '// `pw-booty-strap clean-up` runs this file. Ordinary test runs do not.',
        "import { test } from './index.js';",
        '',
        "test('delete what earlier runs left behind', async ({ cleanUp }) => {",
        '    await cleanUp.leftovers();',
        '});',
        '',
    ].join('\n');
}
