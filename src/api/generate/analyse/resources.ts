// Groups operations into resources and CRUD operations, from their routes and the config.

import { capitalised } from '../../../lib/values/index.ts';
import type { THttpMethod, TResourceOperation } from '../../types/index.ts';
import type { IResourceOverride } from '../../../define-config.ts';
import type { IOperationInfo } from './operations/index.ts';
import { splitWords } from './normalise/index.ts';

/**
 * The operations of one resource, by CRUD operation.
 *
 * @public
 */
export interface IResourceGroup {
    /** The PascalCase resource name, such as `User`. */
    readonly name: string;
    /** The operation behind each CRUD operation the resource supports. */
    readonly operations: Readonly<Partial<Record<TResourceOperation, IOperationInfo>>>;
}

/**
 * The result of grouping.
 *
 * @public
 */
export interface IResourceGrouping {
    /** The resources, sorted by name. */
    readonly groups: readonly IResourceGroup[];
    /** Overrides that matched nothing, and operations that lost a clash. */
    readonly warnings: readonly string[];
}

/**
 * Path segments that are API plumbing rather than resources, such as `api` and `v2`.
 *
 * @internal
 */
export const PLUMBING_SEGMENT = /^(?:api|rest|v\d+(?:\.\d+)*)$/iu;

/**
 * Makes a collection name singular and PascalCase: `order-items` becomes `OrderItem`.
 *
 * @param segment - A path segment.
 * @returns The resource name.
 *
 * @internal
 */
export function resourceNameOf(segment: string): string {
    const words = splitWords(segment);
    const last = words.pop() ?? '';
    const singular = /ies$/iu.test(last)
        ? `${last.slice(0, -3)}y`
        : /(?:ss|us|is)$/iu.test(last)
          ? last
          : last.replace(/s$/iu, '');
    return [...words, singular].map((word) => capitalised(word.toLowerCase())).join('');
}

/**
 * Guesses the resource and CRUD operation of a route.
 *
 * @remarks
 * A path ending in a parameter is an item (`/users/{id}`), and otherwise a collection
 * (`/users`, or `/users/{id}/orders`). Routes that are neither, such as `POST /users/{id}/activate`
 * or `DELETE /users`, are classified by the same rule and can be corrected in the config.
 *
 * An endpoint that holds one thing, such as `/settings`, is read and changed like an item although
 * its path does not end in a parameter.
 *
 * @param method - The HTTP method.
 * @param path - The path pattern.
 * @param isSingle - Whether the path is an endpoint that holds one thing.
 * @returns The guess, or `undefined` when the method has no CRUD meaning (`HEAD`, `OPTIONS`) or
 *   the path has no resource name.
 *
 * @internal
 */
export function inferRoute(
    method: THttpMethod,
    path: string,
    isSingle = false,
): IResourceOverride | undefined {
    const segments = path
        .split('/')
        .filter((segment) => segment.length > 0 && !PLUMBING_SEGMENT.test(segment));
    const isItem = segments.at(-1)?.startsWith('{') === true;
    const name = [...segments].reverse().find((segment) => !segment.startsWith('{'));
    const operations: Partial<Record<THttpMethod, TResourceOperation>> = {
        ...(isItem ? {} : { GET: 'list', POST: 'create' }),
        ...(isItem || isSingle
            ? { GET: 'read', PUT: 'replace', PATCH: 'update', DELETE: 'delete' }
            : {}),
    };
    const operation = operations[method];
    return name === undefined || operation === undefined
        ? undefined
        : { resource: resourceNameOf(name), operation };
}

/**
 * Warns about config overrides that matched no operation.
 *
 * @param overrides - Config corrections, keyed by `"METHOD /path"`.
 * @param matched - The routes that some operation matched.
 * @returns One warning per unmatched override.
 */
function unmatchedOverrideWarnings(
    overrides: Readonly<Record<string, IResourceOverride>>,
    matched: ReadonlySet<string>,
): string[] {
    return Object.keys(overrides)
        .filter((route) => !matched.has(route))
        .map((route) => `The "resources" override for "${route}" matches no operation.`);
}

/**
 * Groups operations into resources, applying the config's overrides.
 *
 * @param operations - Every operation of the API.
 * @param overrides - Config corrections, keyed by `"METHOD /path"`.
 * @param singles - The paths of the endpoints that hold one thing.
 * @returns The resources and any warnings. Operations with no CRUD meaning are left out.
 *
 * @public
 */
export function groupResources(
    operations: readonly IOperationInfo[],
    overrides: Readonly<Record<string, IResourceOverride>>,
    singles: ReadonlySet<string>,
): IResourceGrouping {
    const warnings: string[] = [];
    const matched = new Set<string>();
    const groups = new Map<string, Partial<Record<TResourceOperation, IOperationInfo>>>();
    for (const operation of operations) {
        const route = `${operation.method} ${operation.path}`;
        const override = overrides[route];
        if (override) {
            matched.add(route);
        }
        const assignment =
            override ?? inferRoute(operation.method, operation.path, singles.has(operation.path));
        if (!assignment) {
            continue;
        }
        const group = groups.get(assignment.resource) ?? {};
        const clash = group[assignment.operation];
        const keepClash = clash !== undefined && !override;
        if (clash) {
            const kept = keepClash ? clash : operation;
            warnings.push(
                `${route} and ${clash.method} ${clash.path} are both ${assignment.resource} "${assignment.operation}"; keeping ${kept.method} ${kept.path}. Use "resources" in the config to correct one.`,
            );
        }
        group[assignment.operation] = keepClash ? clash : operation;
        groups.set(assignment.resource, group);
    }
    warnings.push(...unmatchedOverrideWarnings(overrides, matched));
    return {
        groups: [...groups.entries()]
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([name, grouped]) => ({ name, operations: grouped })),
        warnings,
    };
}
