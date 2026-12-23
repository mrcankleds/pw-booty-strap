// What a page object gets from its options: the `util` helpers that every page has and, when the
// page was given an `api` or an `apiUrl`, its `api` client. The type below makes that visible to
// the compiler, so `this.api` is an error on a page without one.

import type { Page } from '@playwright/test';
import type { TApiReference, TApiUtilitiesFor, TFilterMode } from '../../api/types/index.ts';
import { createApiClient, createEndpointClient } from '../../api/client/index.ts';
import { resolveApi } from '../../api/playwright/page-registry.ts';
import { ApiClient } from './ApiClient.ts';
import type { NetworkUtility } from './NetworkUtility.ts';

export { ApiClient } from './ApiClient.ts';
export { NetworkMockUtility } from './NetworkMockUtility.ts';
export { NetworkUtility } from './NetworkUtility.ts';
export { NetworkWaitUtility } from './NetworkWaitUtility.ts';
export type { IWaitForResponseOptions } from './NetworkWaitUtility.ts';

/**
 * Options that a page object can be created with.
 *
 * @public
 */
export interface IBasePageOptions {
    /**
     * A generated API, by slug or definition. When given, `api` is its typed client and
     * takes precedence over `apiUrl`.
     */
    readonly api?: TApiReference;
    /**
     * One endpoint of `api`, by its path in the schema, such as `"/users"`. When given, `api`
     * has just that endpoint's methods. It is unrelated to the page's own `path`.
     */
    readonly endpoint?: string;
    /**
     * How `filterBy` finds its matches on `endpoint`.
     *
     * @defaultValue The API's `filter` from `playwright.config.ts`.
     */
    readonly filter?: TFilterMode;
    /** Base URL of the application's API. When given, `api` becomes available. */
    readonly apiUrl?: string;
}

/**
 * The helpers that every page object has in `util`.
 *
 * @public
 */
export interface IStandardUtilities {
    /** Waits for network responses, and mocks the operations of a generated API. */
    readonly network: NetworkUtility;
}

/**
 * The type of a page's `api`: the typed client for a required `api`, the {@link ApiClient} for a
 * required `apiUrl`, and `unknown` when the options name neither.
 *
 * @typeParam TOptions - The page's options type.
 *
 * @public
 */
export type TPageApi<TOptions extends IBasePageOptions> =
    TApiUtilitiesFor<TOptions, ApiClient> extends {
        /** The API client that the page's options give. */
        readonly api: infer TApi;
    }
        ? TApi
        : unknown;

/**
 * Creates the API client for a page.
 *
 * @remarks
 * There is a client exactly when `api` or `apiUrl` was given, and `api` wins. With an `endpoint` it
 * has just that endpoint's methods. It is resolved through what the generated `test` registered for
 * the page's browser context, so the client has that test's base URL, identity and retry policy.
 *
 * @param page - The Playwright page.
 * @param options - The page's options.
 * @returns The client, which {@link TPageApi} types, or `undefined` without an API.
 * @throws An `Error` when the API or endpoint is unknown, or an `endpoint` has no `api`.
 *
 * @internal
 */
export function createPageApi(page: Page, options: IBasePageOptions | undefined): unknown {
    if (options?.api !== undefined) {
        const { definition, options: clientOptions, request } = resolveApi(page, options.api);
        if (options.endpoint !== undefined) {
            const settings = { ...clientOptions, filter: options.filter };
            return createEndpointClient(definition, request, options.endpoint, settings);
        }
        return createApiClient(definition, request, clientOptions);
    }
    if (options?.endpoint !== undefined) {
        throw new Error(
            `The endpoint "${options.endpoint}" needs a generated API. Set \`api\` to its slug as well, ` +
                "for example `{ api: 'users', endpoint: '/users' }`. A page with only `apiUrl` calls " +
                'paths directly, such as `api.get(path)`.',
        );
    }
    const apiUrl = options?.apiUrl;
    return apiUrl === undefined ? undefined : new ApiClient(page.request, apiUrl);
}
