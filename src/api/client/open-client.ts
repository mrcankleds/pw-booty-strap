// Creates the client that fits an API: one for its operations, or one for its GraphQL schema.

import type { IApiDefinition } from '../types/index.ts';
import { createApiClient } from './client.ts';
import type { TRequestSource } from './fetch/index.ts';
import { createGraphqlClient, isGraphqlDefinition } from './graphql/index.ts';
import type { IApiClientOptions } from './OperationBinder.ts';

/**
 * Creates the client of an API whose kind is known only while the test runs.
 *
 * @param definition - The generated API definition.
 * @param request - What its requests are sent through.
 * @param options - The credential context, the 401 retry switch and the error body switch.
 * @returns The client, which `TApiClientOf` types.
 *
 * @internal
 */
export function openClient(
    definition: IApiDefinition,
    request: TRequestSource,
    options: IApiClientOptions,
): object {
    return isGraphqlDefinition(definition)
        ? createGraphqlClient(definition, request, options)
        : createApiClient(definition, request, options);
}
