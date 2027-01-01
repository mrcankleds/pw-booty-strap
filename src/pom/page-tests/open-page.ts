// Opens a page for a generated test, and notes what a visitor would: where they ended up, what the
// server answered and which errors the page threw.

import type { Locator, Page, Response } from '@playwright/test';
import { withoutTrailingSlashes } from '../../lib/values/index.ts';
import { addressOf, type TPageClass } from './page-class.ts';
import { partsOf } from './page-parts.ts';
import type { IAnyPageSettings, IPageTestFixtures } from './types.ts';

/** How long to wait for a page to show its parts, before looking at what it shows. */
const SETTLING_TIME = 5000;

/**
 * Why a visitor does not see the page that was asked for.
 *
 * @internal
 */
export interface IOpeningProblem {
    /** What happened, and what to change. */
    readonly message: string;
    /** The address that the visitor was sent to, when it is not the page's own. */
    readonly sentTo?: string;
    /** The status that the server answered with, when it means failure. */
    readonly status?: number;
}

/**
 * What happened when a page was opened.
 *
 * @typeParam TPage - The page object.
 *
 * @internal
 */
export interface IOpenedPage<TPage extends object> {
    /** The page object. */
    readonly page: TPage;
    /** The browser page that it drives. */
    readonly browser: Page;
    /**
     * Looks whether this is the page that was asked for. A script may still send the visitor away.
     *
     * @returns Why it is not, or `undefined` when it is.
     */
    readonly problem: () => IOpeningProblem | undefined;
    /** The errors that the page has thrown so far. More are added while the test runs. */
    readonly errors: readonly string[];
}

/** How to open a page. */
interface IOpenOptions {
    /** The name of the page object, for messages. */
    readonly name: string;
    /** What `page-data.ts` says about the page. */
    readonly settings: IAnyPageSettings;
    /**
     * Names the parts to wait for.
     *
     * @param all - The names of all parts.
     * @returns The names of those that should become visible.
     */
    readonly waitFor: (all: readonly string[]) => readonly string[];
    /**
     * Whether the page object may give up on its way, as long as the site answered. Its `goto()` may
     * wait for something that this visitor never sees.
     */
    readonly mayStopEarly?: boolean;
}

/**
 * The part of an address that says which page it is.
 *
 * @param url - The address.
 * @returns It without its query, a trailing slash and a fragment that is not a route.
 */
function placeOf(url: URL): string {
    const route = /^#!?\//u.test(url.hash) ? url.hash.replace(/\?.*$/u, '') : '';
    return withoutTrailingSlashes(`${url.origin}${url.pathname}`) + withoutTrailingSlashes(route);
}

/**
 * Shows an address in a message, without a query that may hold a token.
 *
 * @param url - The address.
 * @param from - The address that the visitor asked for.
 * @returns The path on the same site, and otherwise the whole address.
 */
function shown(url: URL, from: URL): string {
    const path = `${url.pathname}${/^#!?\//u.test(url.hash) ? url.hash.replace(/\?.*$/u, '') : ''}`;
    return url.origin === from.origin ? path : `${url.origin}${path}`;
}

/**
 * Reads the end of an address from a path such as `./users`, which starts at the path of the
 * `baseURL`. A page object does not know that one.
 *
 * @param path - The path of a page object.
 * @returns The end, such as `/users`, or `undefined` for a path that starts elsewhere or adds
 * nothing.
 */
function endBelowBase(path: string | undefined): string | undefined {
    if (path === undefined || /^(?:\/|[a-z][a-z\d+.-]*:)/iu.test(path)) {
        return undefined;
    }
    const root = new URL('http://localhost');
    const end = placeOf(new URL(path, root)).slice(root.origin.length);
    return end === '' ? undefined : end;
}

/**
 * Waits until parts are visible, but not forever: a test says better what is missing.
 *
 * @param parts - The parts of the page.
 * @param names - The names of those to wait for.
 *
 * @internal
 */
export async function settle(
    parts: ReadonlyMap<string, Locator>,
    names: readonly string[],
): Promise<void> {
    await Promise.allSettled(
        names.map(async (name) =>
            parts.get(name)?.waitFor({ state: 'visible', timeout: SETTLING_TIME }),
        ),
    );
}

/** Watches what a browser page does while a page object is opened. */
class PageWatch {
    /** The errors that the page threw. */
    public readonly errors: string[] = [];
    /** The browser page. */
    readonly #page: Page;
    /** The first address that was asked for. */
    #first: string | undefined;
    /** The last answer to a navigation. */
    #answer: Response | undefined;

    /**
     * Starts watching.
     *
     * @param page - The browser page.
     */
    public constructor(page: Page) {
        this.#page = page;
        page.on('pageerror', (error) => {
            this.errors.push(error.message);
        });
        page.on('response', (response) => {
            const request = response.request();
            if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
                this.#first ??= request.url();
                this.#answer = response;
            }
        });
    }

    /**
     * Compares where the visitor is with where they wanted to go.
     *
     * @param path - The path of the page object, or `undefined` when only its `goto()` knows it.
     * @returns Both places for a message, or `undefined` when they are the same.
     */
    public moved(
        path: string | undefined,
    ): { readonly from: string; readonly to: string } | undefined {
        if (this.#first === undefined) {
            return undefined;
        }
        // The first request already has the `baseURL`, but lacks the fragment.
        const wanted = new URL(path ?? '', this.#first);
        const current = new URL(this.#page.url());
        if (path === undefined) {
            current.hash = '';
        }
        const end = endBelowBase(path);
        const isThere =
            end === undefined
                ? placeOf(wanted) === placeOf(current)
                : current.origin === wanted.origin && placeOf(current).endsWith(end);
        return isThere
            ? undefined
            : {
                  from: end === undefined ? shown(wanted, wanted) : `.${end}`,
                  to: shown(current, wanted),
              };
    }

    /**
     * Whether the site has answered.
     *
     * @returns `true` after its first answer.
     */
    public hasAnswer(): boolean {
        return this.#answer !== undefined;
    }

    /**
     * Reads the status of the last navigation.
     *
     * @returns The status when it means failure.
     */
    public failure(): number | undefined {
        const status = this.#answer?.status() ?? 200;
        return status >= 400 ? status : undefined;
    }
}

/**
 * Creates a page object and goes to its address.
 *
 * @typeParam TPage - The page object.
 * @param pageClass - Its class.
 * @param browser - The browser page.
 * @param name - Its name, for the message.
 * @param mayFail - Whether it is fine that going there failed. Asked after it did.
 * @returns The page object, and its path when that is where it goes.
 * @throws An `Error` when it does not say where it is, and whatever going there throws.
 */
async function openByAddress<TPage extends object>(
    pageClass: TPageClass<TPage>,
    browser: Page,
    name: string,
    mayFail: () => boolean,
): Promise<{ readonly page: TPage; readonly path: string | undefined }> {
    const page = new pageClass(browser);
    const address = addressOf(page, browser);
    if (address === undefined) {
        throw new Error(
            `${name} does not say where it is. Give it a \`path\`, or set \`open\` for it in page-data.ts.`,
        );
    }
    await address.open().catch((error: unknown) => {
        if (!mayFail()) {
            throw error;
        }
    });
    return { page, path: address.path };
}

/**
 * Opens a page and waits until it shows its parts.
 *
 * @typeParam TPage - The page object.
 * @param pageClass - Its class.
 * @param fixtures - The fixtures of the test.
 * @param options - How to open it.
 * @returns The page object, and what happened.
 * @throws Whatever opening the page throws, such as a navigation error.
 *
 * @internal
 */
export async function openPage<TPage extends object>(
    pageClass: TPageClass<TPage>,
    fixtures: IPageTestFixtures,
    options: IOpenOptions,
): Promise<IOpenedPage<TPage>> {
    const { name, settings, waitFor, mayStopEarly = false } = options;
    const browser = fixtures.web.page;
    const watch = new PageWatch(browser);
    const { page, path } =
        settings.open === undefined
            ? await openByAddress(pageClass, browser, name, () => mayStopEarly && watch.hasAnswer())
            : // `TPageSettings` checks that it gives this page.
              {
                  page: (await Reflect.apply(settings.open, undefined, [fixtures])) as TPage,
                  path: undefined,
              };
    const parts = partsOf(page);
    await settle(parts, waitFor([...parts.keys()]));
    const problem = (): IOpeningProblem | undefined => {
        // A page that is opened in its own way may have an address of its own too.
        const moved = settings.open === undefined ? watch.moved(path) : undefined;
        if (moved !== undefined) {
            const message = `${name} sent the visitor from ${moved.from} to ${moved.to}. If it is for somebody else, set \`identity\` for it in page-data.ts. If its address alone is not enough, set \`open\`.`;
            return { message, sentTo: moved.to };
        }
        const status = watch.failure();
        return status === undefined
            ? undefined
            : {
                  message: `${name} answered ${String(status)}. If its address alone is not enough, set \`open\` for it in page-data.ts.`,
                  status,
              };
    };
    return { page, browser, problem, errors: watch.errors };
}
