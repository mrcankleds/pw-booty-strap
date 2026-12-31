import type { Page } from '@playwright/test';
import { LOGGER } from '../../log/index.ts';
import { mockedOperation, operationRoute } from '../../api/playwright/mock.ts';
import { resolveApi } from '../../api/playwright/page-registry.ts';
import type {
    IMockOperationOptions,
    TApiReference,
    TDeepPartial,
    TOperationIdOf,
    TOperationResponse,
} from '../../api/types/index.ts';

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
 * // Or give only what matters, and use the rest of the body that was made.
 * const user = await mock.operation('users', 'getUserById', { name: 'Ada' });
 * await page.goto(`/users/${user.id}`);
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
     * @remarks
     * A complete body is served as it is. In any other, the fields that the schema requires are made up,
     * and so is a body that is left out: a list then has one item. Made-up values are the same each time.
     *
     * @typeParam TApi - The API slug or definition.
     * @typeParam TId - The operation id.
     * @param api - The API to mock.
     * @param operationId - The operation's SDK function name.
     * @param body - The response body, or the part of it that matters to the test.
     * @param args - Optional mock response settings.
     * @returns The body that is served, once the route is installed.
     */
    public async operation<TApi extends TApiReference, TId extends TOperationIdOf<TApi>>(
        api: TApi,
        operationId: TId,
        body?: TDeepPartial<TOperationResponse<TApi, TId>>,
        args: IMockOperationOptions = {},
    ): Promise<TOperationResponse<TApi, TId>> {
        const { definition } = resolveApi(this.page, api);
        const { operation, body: served } = await mockedOperation(definition, operationId, body);
        const route = operationRoute(definition.baseUrl, operation.path);
        const { status = 200 } = args;
        LOG.debug(
            `mockOperation ${definition.slug}.${operationId}: ${operation.method} ${operation.path} -> ${String(status)}`,
        );
        await this.page.route(route, async (request) =>
            request.request().method() === operation.method
                ? request.fulfill({ status, json: served })
                : request.fallback(),
        );
        // It matches the schema that the type was generated from.
        return served as TOperationResponse<TApi, TId>;
    }
}
