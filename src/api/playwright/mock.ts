// The pure half of `NetworkUtility.mockOperation`: checking a mock body and building its route.

import { escapeRegExp } from '../../lib/text-pattern.ts';
import { pathPattern } from '../path-pattern.ts';
import type { IApiDefinition, IOperationMeta } from '../types/index.ts';

/**
 * Finds an operation and checks that a mock body matches its response schema.
 *
 * @param definition - The API.
 * @param operationId - The operation's SDK function name.
 * @param body - The body that would be served.
 * @returns The operation's metadata.
 * @throws An `Error` when the operation is unknown or the body fails its schema.
 *
 * @internal
 */
export async function validateMockBody(
    definition: IApiDefinition,
    operationId: string,
    body: unknown,
): Promise<IOperationMeta> {
    const operation = Object.entries(definition.operations).find(
        ([name]) => name === operationId,
    )?.[1];
    if (operation === undefined) {
        throw new Error(`The API "${definition.slug}" has no operation "${operationId}".`);
    }
    try {
        await operation.response.parseAsync(body);
    } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown error';
        throw new Error(
            `The mock body for "${definition.slug}.${operationId}" does not match its response schema: ${reason}`,
            { cause: error },
        );
    }
    return operation;
}

/**
 * Builds the URL pattern that matches every request to one operation, whatever its parameters
 * and query string.
 *
 * @param baseUrl - The API's base URL.
 * @param path - The operation's path template.
 * @returns A regular expression for `page.route`.
 *
 * @internal
 */
export function operationRoute(baseUrl: string, path: string): RegExp {
    const base = new URL(baseUrl);
    const prefix = escapeRegExp(base.origin + base.pathname.replace(/\/+$/u, ''));
    return new RegExp(`^${prefix}${pathPattern(path).source}/?(?:\\?.*)?$`, 'u');
}
