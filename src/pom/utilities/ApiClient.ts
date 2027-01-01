import type { APIRequestContext, APIResponse } from '@playwright/test';
import { withoutTrailingSlashes } from '../../lib/values/index.ts';

/** Request options accepted by every {@link ApiClient} method; the same as Playwright's own. */
type TRequestOptions = Parameters<APIRequestContext['fetch']>[1];

/**
 * Sends HTTP requests to one API, relative to its base URL.
 *
 * @remarks
 * Uses the page's own request context, so requests share the browser's cookies (and therefore
 * its signed-in session). Each method maps onto the Playwright method of the same name and
 * returns the raw `APIResponse`; check it with `expect(response).toBeOK()`.
 *
 * @example
 * ```ts
 * const api = new ApiClient(page.request, 'https://example.com/api');
 * const response = await api.post('/users', { data: { name: 'Ada' } });
 * await expect(response).toBeOK();
 * ```
 *
 * @public
 */
export class ApiClient {
    /** The request context that sends the requests. */
    private readonly request: APIRequestContext;
    /** The API's base URL, without a trailing slash. */
    public readonly baseUrl: string;

    /**
     * Creates a client for one API.
     *
     * @param request - Usually `page.request`.
     * @param baseUrl - The API's base URL, for example `"https://example.com/api"`.
     */
    public constructor(request: APIRequestContext, baseUrl: string) {
        this.request = request;
        // Stored without a trailing slash so that {@link ApiClient.url} can always add one.
        this.baseUrl = withoutTrailingSlashes(baseUrl);
    }

    /**
     * Builds the full URL for a path.
     *
     * @remarks
     * The path is always appended to the base URL, so `"/users"` and `"users"` give the same
     * result. This differs from `new URL()`, where a leading slash would drop the base path.
     *
     * @param path - The path below the base URL.
     * @returns The absolute URL.
     */
    public url(path: string): string {
        return `${this.baseUrl}/${path.replace(/^\/+/u, '')}`;
    }

    /**
     * Sends a `GET` request.
     *
     * @param path - The path below the base URL.
     * @param options - Headers, query parameters and so on.
     * @returns The response.
     */
    public async get(path: string, options?: TRequestOptions): Promise<APIResponse> {
        return this.request.get(this.url(path), options);
    }

    /**
     * Sends a `POST` request.
     *
     * @param path - The path below the base URL.
     * @param options - The body (`data`), headers and so on.
     * @returns The response.
     */
    public async post(path: string, options?: TRequestOptions): Promise<APIResponse> {
        return this.request.post(this.url(path), options);
    }

    /**
     * Sends a `PUT` request.
     *
     * @param path - The path below the base URL.
     * @param options - The body (`data`), headers and so on.
     * @returns The response.
     */
    public async put(path: string, options?: TRequestOptions): Promise<APIResponse> {
        return this.request.put(this.url(path), options);
    }

    /**
     * Sends a `PATCH` request.
     *
     * @param path - The path below the base URL.
     * @param options - The body (`data`), headers and so on.
     * @returns The response.
     */
    public async patch(path: string, options?: TRequestOptions): Promise<APIResponse> {
        return this.request.patch(this.url(path), options);
    }

    /**
     * Sends a `DELETE` request.
     *
     * @param path - The path below the base URL.
     * @param options - Headers, query parameters and so on.
     * @returns The response.
     */
    public async delete(path: string, options?: TRequestOptions): Promise<APIResponse> {
        return this.request.delete(this.url(path), options);
    }
}
