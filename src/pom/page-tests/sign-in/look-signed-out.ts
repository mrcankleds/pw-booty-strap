// Opens a page as somebody without a sign-in, in a browser context of its own.

import type { BrowserContext, Page } from '@playwright/test';
import { shareApis } from '../../../api/playwright/page-registry.ts';
import { WebFixture } from '../../fixtures/index.ts';
import { openPage, settle, type IOpeningProblem } from '../open-page.ts';
import type { TPageClass } from '../page-class.ts';
import { partsOf } from '../page-parts.ts';
import type { IAnyPageSettings, IPageTestFixtures } from '../types.ts';

/** How long to wait for a page to stop loading. Some never do. */
const LOADING_TIME = 5000;

/** How long a step of the page object may wait for something that only shows after a sign-in. */
const STEP_TIME = 5000;

/** How long the site may take to answer. */
const NAVIGATION_TIME = 30_000;

/** The statuses that refuse a visitor. Some sites say `404`, so as not to tell that there is a page. */
const REFUSALS: ReadonlySet<number> = new Set([401, 403, 404]);

/**
 * What somebody without a sign-in saw.
 *
 * @internal
 */
export interface ISignedOutLook {
    /** Why they did not see the page, or `undefined` when they did. */
    readonly problem: IOpeningProblem | undefined;
    /** The names of all parts of the page. */
    readonly parts: readonly string[];
    /** The names of those that they saw. */
    readonly visible: readonly string[];
}

/** Which page to look at. */
interface ILookOptions {
    /** The name of the page object, for messages. */
    readonly name: string;
    /** What `page-data.ts` says about it. */
    readonly settings: IAnyPageSettings;
    /**
     * Names the parts to wait for, but not forever.
     *
     * @param all - The names of all parts.
     * @returns The names of those that may become visible.
     */
    readonly waitFor: (all: readonly string[]) => readonly string[];
}

/**
 * Whether the browser starts with a saved login. Call it before a page is opened, because a site gives
 * every visitor cookies.
 *
 * @param context - The browser context of the test.
 * @returns `true` when something was saved for it.
 *
 * @internal
 */
export async function hasSavedLogin(context: BrowserContext): Promise<boolean> {
    const { cookies, origins } = await context.storageState({ indexedDB: true });
    return cookies.length > 0 || origins.length > 0;
}

/**
 * Whether a visitor was kept from the page, and not merely unlucky.
 *
 * @param problem - Why they did not see it.
 * @returns `true` when they were sent elsewhere or refused, and `false` when the server broke.
 *
 * @internal
 */
export function isRefusal(problem: IOpeningProblem): boolean {
    return problem.status === undefined || REFUSALS.has(problem.status);
}

/**
 * Lists the parts that a visitor can see, once the page has stopped loading.
 *
 * @param browser - The browser page.
 * @param page - The page object.
 * @returns Their names.
 *
 * @internal
 */
export async function visibleParts(browser: Page, page: object): Promise<readonly string[]> {
    await browser.waitForLoadState('networkidle', { timeout: LOADING_TIME }).catch(() => {
        // A page that keeps loading is looked at as it is.
    });
    const parts = [...partsOf(page)];
    const visible = await Promise.all(parts.map(async ([, part]) => part.isVisible()));
    return parts.flatMap(([name], index) => (visible[index] === true ? [name] : []));
}

/**
 * Opens a page without the saved login, and looks at what is there.
 *
 * @remarks
 * The rest of the config still counts, such as `httpCredentials`: they often close a whole test
 * environment, and without them every page would seem to need a sign-in.
 *
 * @param pageClass - The class of the page object.
 * @param fixtures - The fixtures of the test.
 * @param options - Which page.
 * @returns What was seen, or `undefined` when the browser cannot open a second context.
 * @throws Whatever opening the page throws when the site does not answer.
 *
 * @internal
 */
export async function lookSignedOut(
    pageClass: TPageClass,
    fixtures: IPageTestFixtures,
    options: ILookOptions,
): Promise<ISignedOutLook | undefined> {
    const own = fixtures.web.page.context();
    // A context of its own also leaves behind what the project's fixtures did to sign in.
    const context = await own.browser()?.newContext({ storageState: { cookies: [], origins: [] } });
    if (context === undefined) {
        return undefined;
    }
    const forgetApis = shareApis(own, context);
    try {
        context.setDefaultTimeout(STEP_TIME);
        context.setDefaultNavigationTimeout(NAVIGATION_TIME);
        const web = new WebFixture(await context.newPage());
        const { name, settings, waitFor } = options;
        const opened = await openPage(
            pageClass,
            { ...fixtures, web },
            { name, settings, waitFor: () => [], mayStopEarly: true },
        );
        const { browser, page } = opened;
        const parts = partsOf(page);
        const names = [...parts.keys()];
        const before = await visibleParts(browser, page);
        const problem = opened.problem();
        if (problem !== undefined) {
            return { problem, parts: names, visible: before };
        }
        await settle(parts, waitFor(names));
        const visible = await visibleParts(browser, page);
        // A script may have sent the visitor away in the meantime.
        return { problem: opened.problem(), parts: names, visible };
    } finally {
        forgetApis();
        await context.close();
    }
}
