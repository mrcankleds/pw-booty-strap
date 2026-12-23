import type { Page } from '@playwright/test';
import { NetworkMockUtility } from './NetworkMockUtility.ts';
import { NetworkWaitUtility } from './NetworkWaitUtility.ts';

/**
 * Groups the network helpers available for one page.
 *
 * @example
 * ```ts
 * import { NetworkUtility } from 'pw-booty-strap/pom';
 *
 * const network = new NetworkUtility(page);
 * await network.mock.operation('users', 'getUserById', { id: 1, name: 'Ada' });
 * const response = network.wait.forResponse('/api/products', { status: 200 });
 * await page.goto('/products');
 * await response;
 * ```
 *
 * @public
 */
export class NetworkUtility {
    /** Waits for matching network activity. */
    public readonly wait: NetworkWaitUtility;
    /** Mocks network responses. */
    public readonly mock: NetworkMockUtility;

    /**
     * Creates network helpers for one page.
     *
     * @param page - The Playwright page.
     */
    public constructor(page: Page) {
        this.wait = new NetworkWaitUtility(page);
        this.mock = new NetworkMockUtility(page);
    }
}
