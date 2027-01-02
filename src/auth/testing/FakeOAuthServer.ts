// A local HTTP server that stands in for an OAuth or OIDC provider in tests.

import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';

/**
 * A request that the fake server received.
 */
export interface IFakeRequest {
    /** The HTTP method. */
    readonly method: string;
    /** The path and query. */
    readonly path: string;
    /** The request headers. */
    readonly headers: IncomingHttpHeaders;
    /** The raw request body. */
    readonly body: string;
}

/**
 * What the fake server answers with.
 */
export interface IFakeResponse {
    /** The HTTP status. Defaults to 200. */
    readonly status?: number;
    /** A JSON body. */
    readonly json?: unknown;
    /** Extra headers, such as `set-cookie`. */
    readonly headers?: Readonly<Record<string, string | readonly string[]>>;
    /** A delay before answering, in milliseconds. */
    readonly delay?: number;
}

/**
 * Decides the answer to a request.
 */
export type TFakeHandler = (request: IFakeRequest) => IFakeResponse | Promise<IFakeResponse>;

/**
 * A `node:http` server on `127.0.0.1` that records requests and answers through a handler.
 *
 * @remarks
 * Test support only. It never leaves the loopback interface.
 */
export class FakeOAuthServer {
    /** The listening server. */
    readonly #server: Server;

    /**
     * Creates the wrapper. Use {@link FakeOAuthServer.start}.
     *
     * @param server - The listening server.
     * @param origin - The base URL.
     * @param requests - The shared request log.
     */
    private constructor(
        server: Server,
        /** The base URL, such as `http://127.0.0.1:41234`. */
        public readonly origin: string,
        /** Every request received so far, in order. */
        public readonly requests: readonly IFakeRequest[],
    ) {
        this.#server = server;
    }

    /**
     * Starts a server on a free port.
     *
     * @param handler - Decides each answer.
     * @returns The running server.
     */
    public static async start(handler: TFakeHandler): Promise<FakeOAuthServer> {
        const requests: IFakeRequest[] = [];
        const server = createServer((request, response) => {
            const chunks: Buffer[] = [];
            request.on('data', (chunk: Buffer) => chunks.push(chunk));
            request.on('end', () => {
                const recorded: IFakeRequest = {
                    method: request.method ?? 'GET',
                    path: request.url ?? '/',
                    headers: request.headers,
                    body: Buffer.concat(chunks).toString('utf8'),
                };
                requests.push(recorded);
                void Promise.resolve(handler(recorded)).then(async (answer) => {
                    if (answer.delay !== undefined) {
                        await new Promise((resolve) => {
                            setTimeout(resolve, answer.delay);
                        });
                    }
                    response.writeHead(answer.status ?? 200, {
                        'content-type': 'application/json',
                        ...answer.headers,
                    });
                    response.end(answer.json === undefined ? '' : JSON.stringify(answer.json));
                });
            });
        });
        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });
        const address = server.address();
        if (address === null || typeof address === 'string') {
            throw new Error('No port bound.');
        }
        return new FakeOAuthServer(server, `http://127.0.0.1:${address.port}`, requests);
    }

    /**
     * Stops the server.
     *
     * @returns A promise that resolves when it has closed.
     */
    public async stop(): Promise<void> {
        this.#server.closeAllConnections();
        await new Promise<void>((resolve) => {
            this.#server.close(() => {
                resolve();
            });
        });
    }
}
