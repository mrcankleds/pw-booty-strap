import { afterAll, beforeAll } from 'bun:test';
import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import * as z from 'zod';
import { startServer } from '../../lib/testing/start-server.ts';
import type { TSecurityScheme } from '../types/index.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
} from '../client/fetch/playwright/fetch.ts';

/** The credential value every test API resolves for its scheme. */
export const SECRET = 's3cr3t-value';

/**
 * Base URL of a server that echoes the headers and URL it received; assigned once
 * {@link useEchoServer} hooks run.
 */
export let origin = '';

/** Playwright request context shared by the tests; assigned in `beforeAll`. */
export let context: APIRequestContext;

/** Registers hooks that start the echo server, and that open and close the context. */
export function useEchoServer(): void {
    beforeAll(async () => {
        ({ origin } = await startServer((incoming, outgoing) => {
            outgoing.writeHead(200, { 'content-type': 'application/json' });
            outgoing.end(JSON.stringify({ headers: incoming.headers, url: incoming.url }));
        }));
        context = await playwrightRequest.newContext();
    });

    afterAll(async () => {
        await context.dispose();
    });
}

/**
 * Builds a fetch for an API with one secured operation and one open one.
 * @param scheme - The security scheme guarding the secured operation.
 * @param overrides - Option overrides merged over the defaults.
 * @returns The configured fetch.
 */
export function fetchFor(
    scheme: TSecurityScheme,
    overrides: Partial<IPlaywrightFetchOptions> = {},
): TPlaywrightFetch {
    return createPlaywrightFetch(context, {
        auth: { Scheme: () => SECRET },
        securitySchemes: { Scheme: scheme },
        baseUrl: `${origin}/v1`,
        operations: {
            secured: { method: 'GET', path: '/items/{id}', security: [['Scheme']] },
            open: { method: 'GET', path: '/open', security: [] },
        },
        ...overrides,
    });
}

/**
 * Sends a request and returns what the server received.
 * @param send - The fetch under test.
 * @param path - Path appended to the `/v1` base.
 * @param operationId - The operation the request is for.
 * @returns The headers and URL the echo server saw.
 */
export async function echo(
    send: TPlaywrightFetch,
    path: string,
    operationId?: string,
): Promise<{ headers: Record<string, string>; url: string }> {
    const response = await send(`${origin}/v1${path}`, undefined, operationId);
    return z
        .object({ headers: z.record(z.string(), z.string()), url: z.string() })
        .parse(await response.json());
}

/**
 * Finds the last part of the path of a request, by which a test server tells its requests apart.
 * @param input - The request, or its URL.
 * @returns The last part, which is empty when the path ends with a slash.
 */
export function lastSegment(input: Request | string | URL): string {
    return new URL(input instanceof Request ? input.url : input).pathname.split('/').at(-1) ?? '';
}
