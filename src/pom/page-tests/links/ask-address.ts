// Asks for an address the way a visitor without a sign-in would, and only to read it.

import { request, test, type APIRequestContext, type APIResponse } from '@playwright/test';

/** How long an address may take to answer. */
const ANSWER_TIME = 10_000;

/** How often a visitor may be sent on, as in a browser. */
const MOST_REDIRECTS = 20;

/** Headers that sign somebody in. */
const SIGN_IN_HEADERS: ReadonlySet<string> = new Set(['authorization', 'cookie']);

/** Takes the place of the config's own credentials. No request goes to this address, so none has them. */
const NOBODY = { username: '', password: '', origin: 'https://nobody.invalid' };

/**
 * What a site answered.
 *
 * @internal
 */
export interface IAnswer {
    /** The status. */
    readonly status: number;
    /** What the answer says that it holds, such as `text/html`. */
    readonly contentType: string;
    /** Whether the visitor was sent to another address. */
    readonly wasSentOn: boolean;
}

/**
 * Whether an answer means that there is nothing at the address, or that the server broke. A refusal
 * such as `401` or `403` does not: the address exists.
 *
 * @param status - The status.
 * @returns `true` for `404`, `410`, and `500` and above.
 *
 * @internal
 */
export function meansBroken(status: number): boolean {
    return status === 404 || status === 410 || status >= 500;
}

/**
 * Reads the headers that the config sends with every request, without those that sign somebody in.
 *
 * @returns The headers.
 */
function harmlessHeaders(): Record<string, string> {
    const headers = test.info().project.use.extraHTTPHeaders ?? {};
    return Object.fromEntries(
        Object.entries(headers).filter(([name]) => !SIGN_IN_HEADERS.has(name.toLowerCase())),
    );
}

/**
 * Opens a request context for nobody. Playwright gives it the other settings of the test, such as a
 * proxy.
 *
 * @returns The context.
 */
async function newVisitor(): Promise<APIRequestContext> {
    return request.newContext({
        storageState: { cookies: [], origins: [] },
        extraHTTPHeaders: harmlessHeaders(),
        httpCredentials: NOBODY,
    });
}

/**
 * Finds out where an answer sends the visitor.
 *
 * @param response - The answer.
 * @returns The address on the same site, or `undefined` when the visitor stays or leaves the site.
 */
function nextAddress(response: APIResponse): string | undefined {
    const { location } = response.headers();
    const isRedirect = response.status() >= 300 && response.status() < 400;
    if (!isRedirect || location === undefined || !URL.canParse(location, response.url())) {
        return undefined;
    }
    const next = new URL(location, response.url());
    return next.origin === new URL(response.url()).origin ? next.href : undefined;
}

/**
 * Asks for an address, and follows where it leads on the same site.
 *
 * @param visitor - The request context.
 * @param address - The address.
 * @param method - `HEAD` asks for everything but the content.
 * @returns The last answer.
 */
async function follow(
    visitor: APIRequestContext,
    address: string,
    method: 'GET' | 'HEAD',
): Promise<IAnswer> {
    let current = address;
    for (let count = 0; ; count += 1) {
        const response = await visitor.fetch(current, {
            method,
            maxRedirects: 0,
            timeout: ANSWER_TIME,
        });
        const next = nextAddress(response);
        if (next === undefined || count === MOST_REDIRECTS) {
            return {
                status: response.status(),
                contentType: response.headers()['content-type'] ?? '',
                wasSentOn: count > 0,
            };
        }
        current = next;
    }
}

/**
 * Asks for an address as a visitor without a sign-in. It asks without the content first, and once more
 * with it when that fails, because some servers only know `GET`.
 *
 * @param address - The address.
 * @returns The answer, or `undefined` when there was none in time.
 *
 * @internal
 */
export async function askAddress(address: string): Promise<IAnswer | undefined> {
    // One for each address, so that a cookie from one answer never signs in the next request.
    const visitor = await newVisitor();
    try {
        const short = await follow(visitor, address, 'HEAD').catch(() => undefined);
        return short === undefined || short.status >= 400
            ? await follow(visitor, address, 'GET').catch(() => undefined)
            : short;
    } finally {
        await visitor.dispose();
    }
}
