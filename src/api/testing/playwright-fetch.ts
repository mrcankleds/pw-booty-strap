import { afterAll, beforeAll } from 'bun:test';
import { createServer, type Server } from 'node:http';
import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import * as z from 'zod';
import type { TSecurityScheme } from '../types/index.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
} from '../client/fetch/playwright/fetch.ts';

/** The credential value every test API resolves for its scheme. */
export const SECRET = 's3cr3t-value';

/** A local server that echoes the headers and URL it received. */
let server: Server;

/** Base URL of the echo server; assigned once {@link useEchoServer} hooks run. */
export let origin = '';

/** Playwright request context shared by the tests; assigned in `beforeAll`. */
export let context: APIRequestContext;

/** Registers `beforeAll`/`afterAll` hooks that start and stop the echo server and context. */
export function useEchoServer(): void {
    beforeAll(async () => {
        server = createServer((incoming, outgoing) => {
            outgoing.writeHead(200, { 'content-type': 'application/json' });
            outgoing.end(JSON.stringify({ headers: incoming.headers, url: incoming.url }));
        });
        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });
        const address = server.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No TCP port.');
        }
        origin = `http://127.0.0.1:${String(address.port)}`;
        context = await playwrightRequest.newContext();
    });

    afterAll(async () => {
        await context.dispose();
        server.close();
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
