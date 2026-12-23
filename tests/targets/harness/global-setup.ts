import { verifyCache } from './cache.ts';
import { TargetServer } from './server.ts';

/** Environment variable carrying the server origin to the workers. */
export const ORIGIN_VARIABLE = 'TARGETS_ORIGIN';

/**
 * Verifies the cache offline, then serves it on a free loopback port for the run.
 *
 * @returns Playwright's teardown, which stops the server.
 * @throws An `Error` telling the developer to run the fetch script if anything is missing or corrupt.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
    const problems = await verifyCache();
    if (problems.length > 0) {
        throw new Error(
            `The targets cache is not ready:\n${problems.join('\n')}\nRun: node tests/targets/harness/fetch.ts`,
        );
    }
    const server = new TargetServer();
    process.env[ORIGIN_VARIABLE] = await server.start();
    return async () => server.stop();
}
