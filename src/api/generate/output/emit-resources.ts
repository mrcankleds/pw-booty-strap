// Renders the per-resource type aliases of the wrapper, such as `TUserRequest<'create'>`.

import { listOf } from '../../../lib/values/index.ts';
import { CRUD_OPERATIONS, type TResourceOperation } from '../../types/index.ts';
import type { IResourceGroup } from '../analyse/resources.ts';
import { operationTypeNames } from './emit-text.ts';
import type { IOperationTypeNames } from './emit-text.ts';

/**
 * The CRUD operations that have a request body, in the order they are emitted.
 *
 * @internal
 */
const REQUEST_ORDER: readonly TResourceOperation[] = ['create', 'update', 'replace'];

/**
 * Every CRUD operation, in the order response types are emitted: the order of
 * {@link CRUD_OPERATIONS}, without `partial`, which is never a route.
 *
 * @internal
 */
const RESPONSE_ORDER: readonly TResourceOperation[] = CRUD_OPERATIONS.filter(
    (operation): operation is TResourceOperation => operation !== 'partial',
);

/**
 * Lists the CRUD operations of a resource that have a request body, in the order they are emitted.
 *
 * @param group - The resource.
 * @returns The operations with a body.
 */
function operationsWithBody(group: IResourceGroup): TResourceOperation[] {
    return REQUEST_ORDER.filter((operation) => group.operations[operation]?.hasBody === true);
}

/**
 * Names the hey-api types of the operation behind one CRUD operation of a resource.
 *
 * @param group - The resource.
 * @param operation - The CRUD operation, which the caller has checked the resource has.
 * @param exported - The names hey-api exports.
 * @returns The type names.
 */
function typeNamesOf(
    group: IResourceGroup,
    operation: TResourceOperation,
    exported: ReadonlySet<string>,
): IOperationTypeNames {
    return operationTypeNames(group.operations[operation]?.id ?? '', exported);
}

/**
 * Picks the response entry that `partial` is a deep-partial copy of: `read`, else `create`,
 * else whichever operation the resource has.
 *
 * @param group - The resource.
 * @returns The CRUD operation.
 */
function responseBase(group: IResourceGroup): TResourceOperation {
    const present = RESPONSE_ORDER.filter((operation) => group.operations[operation] !== undefined);
    return (
        present.find((operation) => operation === 'read') ??
        present.find((operation) => operation === 'create') ??
        present[0] ??
        'read'
    );
}

/**
 * Picks the request entry that `partial` is a deep-partial copy of: `create`, else `replace`,
 * else `update`.
 *
 * @param operations - The CRUD operations that have a request body.
 * @returns The CRUD operation.
 */
function requestBase(operations: readonly TResourceOperation[]): TResourceOperation {
    return (
        (['create', 'replace', 'update'] as const).find((operation) =>
            operations.includes(operation),
        ) ?? 'create'
    );
}

/**
 * Chooses the local name of each imported type so that none clashes with a name the wrapper
 * declares itself, such as the resource alias `TUserResponse` and the type of an operation
 * called `user`. Types that do not clash keep their name; a clashing one is imported
 * `as <name>Op` (then `Op2`, and so on).
 *
 * @param imported - The generated type names to import.
 * @param declared - The names the wrapper declares or imports otherwise.
 * @returns The local name by imported name.
 *
 * @internal
 */
export function localNamesOf(
    imported: readonly string[],
    declared: ReadonlySet<string>,
): Map<string, string> {
    const taken = new Set([...declared, ...imported]);
    const local = new Map<string, string>();
    for (const name of imported) {
        let candidate = name;
        for (let attempt = 1; declared.has(name) && taken.has(candidate); attempt += 1) {
            candidate = `${name}Op${attempt === 1 ? '' : String(attempt)}`;
        }
        taken.add(candidate);
        local.set(name, candidate);
    }
    return local;
}

/**
 * Looks up the local name of an imported type.
 *
 * @param local - The local names by imported name.
 * @param name - The imported name.
 * @returns The local name, or the name itself when it was not renamed.
 *
 * @internal
 */
export function localOf(local: ReadonlyMap<string, string>, name: string): string {
    return local.get(name) ?? name;
}

/**
 * The type names a resource declares in the wrapper, spelled in one place.
 *
 * @internal
 */
interface IResourceTypeNames {
    /** The by-operation request map, such as `TUserRequests`. Only declared when a body exists. */
    readonly requests: string;
    /** The request alias, such as `TUserRequest`. Only declared when a body exists. */
    readonly request: string;
    /** The by-operation response map, such as `TUserResponses`. */
    readonly responses: string;
    /** The response alias, such as `TUserResponse`. */
    readonly response: string;
}

/**
 * Spells the type names a resource declares in the wrapper.
 *
 * @param group - The resource.
 * @returns The four names.
 */
function resourceTypeNames(group: IResourceGroup): IResourceTypeNames {
    return {
        requests: `T${group.name}Requests`,
        request: `T${group.name}Request`,
        responses: `T${group.name}Responses`,
        response: `T${group.name}Response`,
    };
}

/**
 * Lists the type names that the aliases of a resource declare in the wrapper.
 *
 * @param group - The resource.
 * @returns The names; the request aliases only when an operation has a body.
 *
 * @internal
 */
export function declaredByResource(group: IResourceGroup): string[] {
    const hasBody = operationsWithBody(group).length > 0;
    const names = resourceTypeNames(group);
    return listOf(names.responses, names.response, hasBody && [names.requests, names.request]);
}

/**
 * Renders the type aliases of one resource.
 *
 * @param group - The resource.
 * @param exported - The names hey-api exports.
 * @param local - The local name of each imported type.
 * @returns The source text.
 *
 * @internal
 */
export function renderResource(
    group: IResourceGroup,
    exported: ReadonlySet<string>,
    local: ReadonlyMap<string, string>,
): string {
    const { name } = group;
    const names = resourceTypeNames(group);
    const withBody = operationsWithBody(group);
    const present = RESPONSE_ORDER.filter((operation) => group.operations[operation]);
    const baseOfRequests = requestBase(withBody);
    const baseOfResponses = responseBase(group);
    const requestMembers = withBody.map(
        (operation) =>
            `${operation}: ${localOf(local, typeNamesOf(group, operation, exported).request)}['body']`,
    );
    const responseMembers = present.map((operation) => {
        const type = typeNamesOf(group, operation, exported).response;
        return `${operation}: ${exported.has(type) ? localOf(local, type) : 'unknown'}`;
    });
    const requests =
        withBody.length === 0
            ? []
            : [
                  `/** Request bodies of the ${name} resource, by CRUD operation. */`,
                  `type ${names.requests} = TCrudShapes<{ ${requestMembers.join('; ')} }, '${baseOfRequests}'>;`,
                  '',
              ];
    const requestAlias =
        withBody.length === 0
            ? []
            : [
                  '',
                  `/** A ${name} request body for one CRUD operation; \`partial\` is a deep-partial \`${baseOfRequests}\`. */`,
                  `export type ${names.request}<TOperation extends keyof ${names.requests}> = ${names.requests}[TOperation];`,
              ];
    return [
        ...requests,
        `/** Response bodies of the ${name} resource, by CRUD operation. */`,
        `type ${names.responses} = TCrudShapes<{ ${responseMembers.join('; ')} }, '${baseOfResponses}'>;`,
        ...requestAlias,
        '',
        `/** A ${name} response body for one CRUD operation; \`partial\` is a deep-partial \`${baseOfResponses}\`. */`,
        `export type ${names.response}<TOperation extends keyof ${names.responses}> = ${names.responses}[TOperation];`,
    ].join('\n');
}
