// Finds out which port Chromium chose for the programs that want to connect to it.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** The file in which Chromium notes the port that it chose. */
const PORT_FILE = 'DevToolsActivePort';

/** How long Chromium gets to note its port, in milliseconds. */
const PORT_TIMEOUT = 10_000;

/** The time between two looks at the file, in milliseconds. */
const PORT_INTERVAL = 50;

/**
 * Reads the port that a browser chose.
 *
 * @remarks
 * Playwright does not wait for this port, so the file can appear a moment after the browser has started.
 *
 * @param folder - The profile folder of the browser.
 * @param timeout - How long to wait for the port, in milliseconds.
 * @returns The port.
 * @throws An `Error` when the browser has not noted a port in time.
 *
 * @internal
 */
export async function readDebuggingPort(folder: string, timeout = PORT_TIMEOUT): Promise<number> {
    const deadline = Date.now() + timeout;
    let problem: unknown;
    do {
        try {
            const content = await readFile(path.join(folder, PORT_FILE), 'utf8');
            // The port is complete once the line after it has begun.
            const port = /^(\d+)\n/u.exec(content)?.[1];
            if (port !== undefined) {
                return Number(port);
            }
        } catch (error: unknown) {
            // The file is not there yet, or Windows still has it locked.
            problem = error;
        }
        await sleep(PORT_INTERVAL);
    } while (Date.now() < deadline);
    throw new Error(
        `Lighthouse could not connect to Chromium, which did not open a port within ${String(timeout / 1000)} seconds.`,
        { cause: problem },
    );
}
