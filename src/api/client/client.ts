// Builds the typed client of one API. This is the only place where the loosely typed SDK functions
// meet the precisely typed `TApiClient`. It does not import hey-api.

import type {
    IApiDefinition,
    IEndpointSettings,
    IOperationMeta,
    TApiClient,
    TEndpointMap,
    TFilterMode,
    TOperationTypes,
} from '../types/index.ts';
import { buildEndpointClient } from './endpoint/index.ts';
import type { TRequestSource } from './fetch/index.ts';
import { OperationBinder, type IApiClientOptions } from './OperationBinder.ts';
import { ApiStream } from './stream/index.ts';

/**
 * Creates the typed client for one API, sending its requests through Playwright.
 *
 * @remarks
 * Response bodies are validated with the operation's Zod schema. Error statuses reject with an
 * `ApiError`, and a request or response body that does not match the schema rejects with an
 * `ApiValidationError`.
 *
 * `client.endpoint('/users')` calls the same operations by path and HTTP method. The client of an
 * endpoint is built on first use and then reused.
 *
 * @example
 * ```ts
 * import { test } from '@playwright/test';
 * import { createApiClient } from 'pw-booty-strap/api';
 * // Written by `generate-api` for an API with the slug `shop`.
 * import { SHOP_API } from './api/shop/index.ts';
 *
 * test('lists the products', async ({ request }) => {
 *     const shop = createApiClient(SHOP_API, request);
 *     const { response } = await shop.listProducts();
 *     const products = await shop.endpoint('/products').get();
 * });
 * ```
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoints - The API's endpoints, by path.
 * @typeParam TFilter - The API's filter mode.
 * @param definition - The generated API definition.
 * @param request - Usually `page.request` or the `request` fixture, or a function that opens one.
 * @param options - The credential context, the 401 retry switch and the error body switch.
 * @returns The typed client.
 *
 * @public
 */
export function createApiClient<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>,
    TFilter extends TFilterMode = 'auto',
>(
    definition: IApiDefinition<string, TOperations, TEndpoints, TFilter>,
    request: TRequestSource,
    options: IApiClientOptions = {},
): TApiClient<TOperations, TEndpoints, TFilter> {
    const binder = new OperationBinder(definition, request, options);
    const opened = new Map<string, object>();
    /**
     * Opens an endpoint, building its client the first time.
     *
     * @param path - The endpoint's path in the schema.
     * @param settings - The filter mode, to use another one than the API's.
     * @returns The endpoint's client.
     */
    const endpoint = (path: string, settings: IEndpointSettings = {}): object => {
        const mode = settings.filter ?? definition.filter ?? 'auto';
        const key = `${mode} ${path}`;
        const client = opened.get(key) ?? buildEndpointClient(definition, binder, path, mode);
        opened.set(key, client);
        return client;
    };
    const described: Readonly<Record<string, IOperationMeta>> = definition.operations;
    const operations = Object.keys(definition.sdk).map((id) => {
        const call = binder.bind(id);
        if (described[id]?.stream === undefined) {
            return [id, call] as const;
        }
        const open = binder.stream(id);
        const stream = (input?: object): ApiStream => new ApiStream(async () => open(input));
        return [id, Object.assign(call, { stream })] as const;
    });
    // The SDK functions are generic over `ThrowOnError` and are stored as
    // `(options: never) => Promise<unknown>`, which TypeScript cannot relate to `TApiClient`. Each
    // entry is built from the definition's own operation ids, and the generator emits `TOperations` and
    // the SDK together, so the assertion only restores what generation guarantees.
    return { ...Object.fromEntries(operations), endpoint } as unknown as TApiClient<
        TOperations,
        TEndpoints,
        TFilter
    >;
}
