// The pure half of `NetworkUtility.mockOperation`: finding a mock's body and building its route.

import { escapeRegExp, withoutTrailingSlashes } from '../../lib/values/index.ts';
import { pathPattern } from '../path-pattern.ts';
import type { IApiDefinition, IOperationMeta, IResponseSchema } from '../types/index.ts';

/**
 * What a mock serves.
 *
 * @internal
 */
interface IMockedOperation {
    /** The operation's metadata. */
    readonly operation: IOperationMeta;
    /** The whole body. */
    readonly body: unknown;
}

/**
 * Whether a body matches a response schema.
 *
 * @param schema - The schema.
 * @param body - The body.
 * @returns `true` when it does.
 */
async function matches(schema: IResponseSchema, body: unknown): Promise<boolean> {
    return schema.parseAsync(body).then(
        () => true,
        () => false,
    );
}

/**
 * Finds an operation and the body to serve for it. A body that matches the response schema stays as it
 * is. Otherwise, what is missing is made from the schema, and the result is checked.
 *
 * @param definition - The API.
 * @param operationId - The operation's SDK function name.
 * @param given - The body, or the part of it that matters.
 * @returns The operation and its body.
 * @throws An `Error` when the operation is unknown or the body fails its schema.
 *
 * @internal
 */
export async function mockedOperation(
    definition: IApiDefinition,
    operationId: string,
    given: unknown,
): Promise<IMockedOperation> {
    const operation = Object.entries(definition.operations).find(
        ([name]) => name === operationId,
    )?.[1];
    if (operation === undefined) {
        throw new Error(`The API "${definition.slug}" has no operation "${operationId}".`);
    }
    if (await matches(operation.response, given)) {
        return { operation, body: given };
    }
    // Imported here, because few tests need it and it loads Zod.
    const { completeBody } = await import('./mock-body.ts');
    const body = completeBody(operation.response, given);
    try {
        await operation.response.parseAsync(body);
    } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown error';
        throw new Error(
            `The mock body for "${definition.slug}.${operationId}" does not match its response schema: ${reason}`,
            { cause: error },
        );
    }
    return { operation, body };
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
    const prefix = escapeRegExp(base.origin + withoutTrailingSlashes(base.pathname));
    return new RegExp(`^${prefix}${pathPattern(path).source}/?(?:\\?.*)?$`, 'u');
}
