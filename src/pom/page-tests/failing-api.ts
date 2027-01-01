// Makes the API request of a page fail, to see whether the page tells its visitor.

import type { Page, Route } from '@playwright/test';
import { followsTemplate } from '../../api/path-pattern.ts';
import { withoutTrailingSlashes } from '../../lib/values/index.ts';

/**
 * Whether an address ends in the path of an endpoint, whatever address the API has in the browser.
 *
 * @param pathname - The path of the address.
 * @param endpoint - The endpoint, such as `/users/{id}`.
 * @returns `true` when it does.
 *
 * @internal
 */
export function endsWithEndpoint(pathname: string, endpoint: string): boolean {
    const segments = withoutTrailingSlashes(pathname).split('/');
    const count = endpoint.split('/').filter((segment) => segment !== '').length;
    return followsTemplate(`/${segments.slice(-count).join('/')}`, '', endpoint);
}

/**
 * Handles every `GET` that the page's scripts send to an endpoint. Other requests go on as usual.
 *
 * @param page - The browser page.
 * @param endpoint - The endpoint.
 * @param handle - Answers a request.
 *
 * @internal
 */
export async function routeReads(
    page: Page,
    endpoint: string,
    handle: (route: Route) => Promise<void>,
): Promise<void> {
    await page.route(
        (url) => endsWithEndpoint(url.pathname, endpoint),
        async (route) => {
            const request = route.request();
            const isCall = ['fetch', 'xhr'].includes(request.resourceType());
            await (request.method() === 'GET' && isCall ? handle(route) : route.fallback());
        },
    );
}

/**
 * Answers `500` to every `GET` that the page's scripts send to an endpoint.
 *
 * @param page - The browser page.
 * @param endpoint - The endpoint.
 * @returns A function that tells whether the page has sent one.
 *
 * @internal
 */
export async function failRequestsTo(page: Page, endpoint: string): Promise<() => boolean> {
    let wasCalled = false;
    await routeReads(page, endpoint, async (route) => {
        wasCalled = true;
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    });
    return () => wasCalled;
}
