import type { Page } from '@playwright/test';
import { LOGGER } from '../../log/index.ts';
import { operationRoute, validateMockBody } from '../../api/playwright/mock.ts';
import { resolveApi } from '../../api/playwright/page-registry.ts';
import type { IMockOperationOptions } from '../../api/types/index.ts';
import type { TApiReference, TOperationIdOf, TOperationResponse } from '../../api/types/index.ts';

/** The logger for network helpers. */
const LOG = LOGGER.child('network');

/**
 * Network mocking helpers for a page.
 *
 * @remarks
 * For a response that needs no schema check, use Playwright's `page.route` directly.
 *
 * @example
 * ```ts
 * import { NetworkMockUtility } from 'pw-booty-strap/pom';
 *
 * const mock = new NetworkMockUtility(page);
 * await mock.operation('users', 'getUserById', { id: 1, name: 'Ada' });
 * await page.goto('/users/1');
 * ```
 *
 * @public
 */
export class NetworkMockUtility {
    /** The page whose requests are mocked. */
    private readonly page: Page;

    /**
     * Creates network mocks for a page.
     *
     * @param page - The Playwright page.
     */
    public constructor(page: Page) {
        this.page = page;
    }

    /**
     * Answers requests to one generated API operation with a schema-checked body.
     *
     * @typeParam TApi - The API slug or definition.
     * @typeParam TId - The operation id.
     * @param api - The API to mock.
     * @param operationId - The operation's SDK function name.
     * @param body - The response body, typed by the operation.
     * @param args - Optional mock response settings.
     * @returns A promise that resolves when the route is installed.
     */
    public async operation<TApi extends TApiReference, TId extends TOperationIdOf<TApi>>(
        api: TApi,
        operationId: TId,
        body: TOperationResponse<TApi, TId>,
        args: IMockOperationOptions = {},
    ): Promise<void> {
        const { definition } = resolveApi(this.page, api);
        const operation = await validateMockBody(definition, operationId, body);
        const route = operationRoute(definition.baseUrl, operation.path);
        const { status = 200 } = args;
        LOG.debug(
            `mockOperation ${definition.slug}.${operationId}: ${operation.method} ${operation.path} -> ${String(status)}`,
        );
        await this.page.route(route, async (request) =>
            request.request().method() === operation.method
                ? request.fulfill({ status, json: body })
                : request.fallback(),
        );
    }
}
