import { test as base } from '../../../src/pom/index.ts';
import { cachedFilePath, sourceUrl } from './cache.ts';
import { ORIGIN_VARIABLE } from './global-setup.ts';
import { ALL_TARGETS } from './manifest/index.ts';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const NETWORK_PROTOCOLS = new Set(['http:', 'https:', 'ws:', 'wss:']);

/** Reports whether a URL leaves the machine, so the suite can refuse it. */
function isExternal(url: URL | string): boolean {
    const { protocol, hostname } = typeof url === 'string' ? new URL(url) : url;
    return NETWORK_PROTOCOLS.has(protocol) && !LOOPBACK_HOSTS.has(hostname);
}

/** The cached copy of each pinned npm file, by the CDN address that pages load it from. */
const CDN_FILES: ReadonlyMap<string, string> = new Map(
    ALL_TARGETS.filter((target) => target.host === 'npm').flatMap((target) =>
        Object.keys(target.files).map(
            (file) => [sourceUrl(target, file), cachedFilePath(target, file)] as const,
        ),
    ),
);

/** Fixtures added on top of the package's own `test`. */
interface ITargetFixtures {
    /** The URLs of every request or websocket this test's context refused. */
    readonly blocked: string[];
}

/**
 * The package's `test`, with the static-server origin as `baseURL` and every context closed to
 * the outside world: non-loopback requests and websockets are refused and recorded in `blocked`.
 * A pinned file that a page loads from the CDN comes from the cache instead.
 */
export const test = base.extend<ITargetFixtures>({
    // Playwright requires the first argument to be a destructuring pattern, even with no fixtures.
    // eslint-disable-next-line no-empty-pattern
    baseURL: async ({}, use) => {
        const origin = process.env[ORIGIN_VARIABLE];
        if (origin === undefined) {
            throw new Error(`${ORIGIN_VARIABLE} is not set; the targets global setup did not run.`);
        }
        await use(origin);
    },
    blocked: [
        async ({ context }, use) => {
            const refused: string[] = [];
            await context.route(isExternal, async (route) => {
                const url = route.request().url();
                const cached = CDN_FILES.get(url);
                if (cached !== undefined) {
                    // The pages load these with `crossorigin`, so the browser checks this header.
                    const headers = { 'Access-Control-Allow-Origin': '*' };
                    await route.fulfill({ path: cached, headers });
                    return;
                }
                refused.push(url);
                await route.abort('blockedbyclient');
            });
            await context.routeWebSocket(isExternal, async (socket) => {
                refused.push(socket.url());
                await socket.close();
            });
            await use(refused);
        },
        { auto: true },
    ],
});

export { expect } from '../../../src/pom/index.ts';
