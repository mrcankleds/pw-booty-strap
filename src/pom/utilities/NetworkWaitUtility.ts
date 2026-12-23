import { errors, type Page, type Response } from '@playwright/test';

/** Options for {@link NetworkWaitUtility.forResponse}. */
export interface IWaitForResponseOptions {
    /** Only match responses with this status code. Any status matches when omitted. */
    readonly status?: number;
    /** How long to wait, in milliseconds. Playwright's configured timeout applies when omitted. */
    readonly timeout?: number;
}

/**
 * Wait helpers for a page's network traffic.
 *
 * @remarks
 * Start waiting before the action that sends the request, and await the result afterwards. A wait
 * that starts after the action can miss a fast response.
 *
 * @example
 * ```ts
 * import { expect, NetworkWaitUtility } from 'pw-booty-strap/pom';
 *
 * const waiting = new NetworkWaitUtility(page).forResponse('/api/orders', { status: 201 });
 * await page.getByRole('button', { name: 'Place order' }).click();
 * const response = await waiting;
 * expect(await response.json()).toMatchObject({ status: 'placed' });
 * ```
 *
 * @public
 */
export class NetworkWaitUtility {
    /** The page whose responses are observed. */
    private readonly page: Page;

    /**
     * Creates a network wait helper for a page.
     *
     * @param page - The Playwright page.
     */
    public constructor(page: Page) {
        this.page = page;
    }

    /**
     * Waits for the first response whose URL and optional status match.
     *
     * @remarks
     * URLs are matched exactly as by Playwright's `page.waitForResponse`: a string is a glob, or a
     * full URL, and a relative one is resolved against `baseURL`. It is not a substring match.
     *
     * @param url - A URL or glob, such as `/api/users`, or a regular expression.
     * @param args - Optional status filter and timeout in milliseconds.
     * @returns The matching Playwright `Response`, for reading its `status()`, `json()` or `text()`.
     * @throws A Playwright `TimeoutError` naming the URL and status when nothing matched in time.
     */
    public async forResponse(
        url: string | RegExp,
        args: IWaitForResponseOptions = {},
    ): Promise<Response> {
        const { status, timeout } = args;
        const options = timeout === undefined ? {} : { timeout };
        try {
            if (status === undefined) {
                return await this.page.waitForResponse(url, options);
            }
            if (typeof url === 'string') {
                return await this.firstWithStatus(url, status, options);
            }
            return await this.page.waitForResponse((response) => {
                url.lastIndex = 0;
                return response.status() === status && url.test(response.url());
            }, options);
        } catch (error) {
            if (!(error instanceof errors.TimeoutError)) {
                throw error;
            }
            throw timeoutError(url, args, error);
        }
    }

    /**
     * Waits for the first response matching both a URL string and a status.
     *
     * @remarks
     * Playwright exposes its glob matching only through `page.waitForResponse`, which stops at the
     * first URL match whatever its status, so this waits again after each match with another status.
     * No response can slip between two waits: Playwright dispatches each response in a macrotask of
     * its own, and a resolved wait reaches the next registration through microtasks only. Reports
     * therefore gain one step per URL match, not one per response.
     *
     * A separate wait that matches nothing keeps the overall timeout, including Playwright's
     * configured one, and stays subscribed to responses between the other waits.
     *
     * @param url - A URL or glob.
     * @param status - The status code to match.
     * @param options - The overall timeout, if given.
     * @returns The first matching response.
     * @throws A Playwright `TimeoutError` when nothing matched in time.
     */
    private async firstWithStatus(
        url: string,
        status: number,
        options: Pick<IWaitForResponseOptions, 'timeout'>,
    ): Promise<Response> {
        const settled = new AbortController();
        const { signal } = settled;
        const deadline = this.page.waitForResponse(() => false, { ...options, signal });
        const next = async (): Promise<Response> => {
            const response = await this.page.waitForResponse(url, { timeout: 0, signal });
            return response.status() === status ? response : next();
        };
        try {
            return await Promise.race([next(), deadline]);
        } finally {
            settled.abort();
        }
    }
}

/**
 * Describes a timed-out wait without repeating any query string.
 *
 * @param url - The URL, glob or regular expression that was awaited.
 * @param args - The status and timeout that were asked for.
 * @param cause - Playwright's own timeout error.
 * @returns A `TimeoutError` to throw in its place.
 */
function timeoutError(url: string | RegExp, args: IWaitForResponseOptions, cause: Error): Error {
    const { status, timeout } = args;
    const pattern = typeof url === 'string' ? `"${url.replace(/\?.*/su, '?…')}"` : String(url);
    const wanted = status === undefined ? '' : ` with status ${String(status)}`;
    const limit =
        timeout === undefined ? "Playwright's configured timeout" : `${String(timeout)} ms`;
    const error = new errors.TimeoutError(
        `No response matched URL ${pattern}${wanted} within ${limit}. Start waiting before the ` +
            'action that sends the request, and check the URL and status.',
    );
    // Playwright's own message repeats the URL, so it is only kept when there is no query to leak.
    if (typeof url !== 'string' || !url.includes('?')) {
        error.cause = cause;
    }
    return error;
}
