// Starts the small HTTP servers that tests send requests to.

import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';

/** A server that is listening. */
export interface ITestServer {
    /** Its address, such as `http://127.0.0.1:41234`. */
    readonly origin: string;
    /** Stops it, and drops the connections that are still open. */
    readonly close: () => Promise<void>;
}

/**
 * Starts a server on a free port of this computer.
 *
 * @remarks
 * It does not keep the process running, so a file of tests may leave it open.
 *
 * @param handler - Answers each request.
 * @returns The server, once it is listening.
 * @throws The error of the server, when it cannot listen.
 *
 * @internal
 */
export async function startServer(handler: RequestListener): Promise<ITestServer> {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    server.unref();
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('The test server has no TCP port.');
    }
    return {
        origin: `http://127.0.0.1:${String(address.port)}`,
        close: async () => {
            const closed = once(server, 'close');
            server.close();
            server.closeAllConnections();
            await closed;
        },
    };
}
