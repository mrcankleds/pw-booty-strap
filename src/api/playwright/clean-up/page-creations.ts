// Records what the pages of a test create by calling the APIs themselves.
//
// Choice: a route, and not only the `response` event. A browser throws a response away when the page
// moves on, and with it the identifier of what was just saved. So where the page and the API share an
// address, Playwright sends the request and reads the answer first. It must not do that across
// addresses, where the browser decides whether the page may call the API at all and which cookies it
// sends: a test would pass although the page is broken. There the answer is only watched, and so it is
// in WebKit, where Playwright cannot hand a page a redirect.

import type { BrowserContext, Request, Response, Route } from '@playwright/test';
import { neverArrived, type IAnswer, type TFinishCall } from '../../client/index.ts';
import type { CreationTracker } from './CreationTracker.ts';

/** How long, in milliseconds, to wait at the end of a test for answers that are still to come. */
const LAST_ANSWERS_TIMEOUT = 2000;

/**
 * Whether the browser itself lets a page read everything about a request, because both have the same
 * origin.
 *
 * @param request - The request.
 * @returns `false` too when the page cannot be told, as for a service worker.
 */
function hasSameOrigin(request: Request): boolean {
    try {
        return new URL(request.frame().url()).origin === new URL(request.url()).origin;
    } catch {
        return false;
    }
}

/**
 * Reads what a watched response tells.
 *
 * @param response - The response.
 * @returns The answer. It has no body when the page has moved on.
 */
async function answerOf(response: Response): Promise<IAnswer> {
    const body = await response.text().catch(() => undefined);
    return { status: response.status(), location: response.headers()['location'], body };
}

/**
 * Starts recording what the pages of a context create.
 *
 * @remarks
 * A mock that a test sets with `route` wins over this one, so what it answers is never recorded.
 * The same goes for a test that forwards a request itself, with `route.fetch`.
 *
 * @param context - The test's browser context.
 * @param tracker - The test's tracker.
 * @param identity - The API identity that can delete what the pages create, or an empty string.
 * @returns A function to call before the context closes. It waits for answers that are on their way.
 *
 * @internal
 */
export async function trackPages(
    context: BrowserContext,
    tracker: CreationTracker,
    identity: string,
): Promise<() => Promise<void>> {
    const watched = new Map<Request, TFinishCall>();
    const forwarded = new WeakSet<Request>();
    const jobs = new Set<Promise<void>>();
    // WebKit refuses a redirect as an answer, and the page would then wait for ever.
    const forwards = context.browser()?.browserType().name() !== 'webkit';
    /**
     * Keeps a job until it is done, so that the end of the test can wait for it.
     *
     * @param job - The job, which never rejects.
     */
    const keep = (job: Promise<void>): void => {
        jobs.add(job);
        void job.finally(() => jobs.delete(job));
    };
    /**
     * Sends a request for the page, records what it created, and hands the page the answer.
     *
     * @param route - The page's request.
     * @param finish - Tells the tracker how it ended.
     */
    const forward = async (route: Route, finish: TFinishCall): Promise<void> => {
        forwarded.add(route.request());
        try {
            const response = await route.fetch({ maxRedirects: 0, timeout: 0 });
            const location = response.headers()['location'];
            finish({ status: response.status(), location, body: await response.text() });
            await route.fulfill({ response });
        } catch (error: unknown) {
            // The server cannot be reached, or the page is gone. A page sees the first as it always
            // would, and the second needs no answer. Finishing twice changes nothing.
            if (neverArrived(error)) {
                finish('not sent');
            }
            await route.abort('failed').catch(() => undefined);
        }
    };
    await context.route(
        (url) => tracker.creates('POST', url) || tracker.creates('PUT', url),
        async (route, request) => {
            const finish = tracker.start(request.method(), new URL(request.url()), identity);
            if (finish === undefined) {
                await route.fallback();
            } else if (forwards && hasSameOrigin(request) && !request.isNavigationRequest()) {
                const job = forward(route, finish);
                keep(job);
                await job;
            } else {
                watched.set(request, finish);
                await route.fallback();
            }
        },
    );
    /**
     * Records what a response that nothing forwarded says.
     *
     * @param response - The response.
     */
    const watch = async (response: Response): Promise<void> => {
        const request = response.request();
        let finish = watched.get(request);
        watched.delete(request);
        // A test's own route may have let the request go on. A mocked answer came from no server.
        if (finish === undefined && (await response.serverAddr().catch(() => null)) !== null) {
            finish = tracker.start(request.method(), new URL(request.url()), identity);
        }
        finish?.(await answerOf(response));
    };
    context.on('response', (response) => {
        const request = response.request();
        if (!forwarded.has(request) && tracker.creates(request.method(), new URL(request.url()))) {
            keep(watch(response));
        }
    });
    return async () => {
        const answers = [...watched.keys()].map(async (request) => request.response());
        let timer: NodeJS.Timeout | undefined;
        const limit = new Promise<void>((done) => {
            timer = setTimeout(done, LAST_ANSWERS_TIMEOUT);
        });
        await Promise.race([Promise.allSettled([...answers, ...jobs]), limit]);
        await Promise.race([Promise.allSettled(jobs), limit]);
        clearTimeout(timer);
    };
}
