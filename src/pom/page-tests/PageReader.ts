// Reads the page objects for `generate-ui`: their parts, their API, and what the running site shows. It
// runs in a temporary test file, because only Playwright loads a project's files the way tests do.

import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isRecord } from '../../lib/values/index.ts';
import {
    PAGE_NAMES_FILE,
    type IPageApi,
    type IPageDescription,
    type IPageVisit,
    type ISignedOutVisit,
} from '../../lib/settings/index.ts';
import { PAGE_LINKS_FILE, PAGE_LOOK_FILE, type IPageLookProblem } from '../../lib/page-draft.ts';
import { pageConfigOf } from '../templates/define-page.ts';
import { linkedPages, lookAtPage, type IPageAddressRequest } from './draft/index.ts';
import { emptyListsOf } from './empty-api.ts';
import { failRequestsTo } from './failing-api.ts';
import { openPage, type IOpenedPage } from './open-page.ts';
import { addressOf, isPageClass, type TPageClass } from './page-class.ts';
import { endpointOf, listOf } from './page-list.ts';
import { partIsListed, partsOf } from './page-parts.ts';
import { hasSavedLogin, isRefusal, lookSignedOut, visibleParts } from './sign-in/index.ts';
import type { IAnyPageSettings, IPageTestFixtures, TPageModule } from './types.ts';

/**
 * Reads which endpoint a page object uses.
 *
 * @param page - The page object.
 * @returns The endpoint and its methods, or `undefined` when it names none.
 */
function apiOf(page: object): IPageApi | undefined {
    const { api, endpoint } = pageConfigOf(page.constructor) ?? {};
    if (api === undefined || endpoint === undefined) {
        return undefined;
    }
    const client: unknown = Reflect.get(page, 'api');
    return {
        slug: typeof api === 'string' ? api : api.slug,
        endpoint,
        methods: Object.keys(isRecord(client) ? client : {}),
    };
}

/**
 * Writes what was seen on a page, or why it could not be opened.
 *
 * @param file - The absolute path of the file to write.
 * @param see - Opens the page and looks at it.
 */
async function writeSeen(file: string, see: () => Promise<unknown>): Promise<void> {
    const seen = await see().catch(
        (error: unknown): IPageLookProblem => ({
            problem: error instanceof Error ? error.message : String(error),
        }),
    );
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(seen), 'utf8');
}

/**
 * Reads one page object for `generate-ui`.
 *
 * @internal
 */
export class PageReader {
    /** The name that the page object is exported with. */
    public readonly name: string;
    /** Its class. */
    readonly #pageClass: TPageClass;
    /** What `page-data.ts` says about it. */
    readonly #settings: IAnyPageSettings;
    /** The folder for the results. */
    readonly #results: string;
    /** Whether another page object extends it. */
    readonly #isBase: boolean;
    /** The parts that somebody with a saved login saw, once they have opened the page. */
    #seenSignedIn: readonly string[] | undefined;

    /**
     * Creates a reader.
     *
     * @param name - The name that the page object is exported with.
     * @param pageClass - Its class.
     * @param settings - What `page-data.ts` says about it.
     * @param results - The folder for the results.
     * @param isBase - Whether another page object extends it.
     */
    private constructor(
        name: string,
        pageClass: TPageClass,
        settings: IAnyPageSettings,
        results: string,
        isBase: boolean,
    ) {
        this.name = name;
        this.#pageClass = pageClass;
        this.#settings = settings;
        this.#results = results;
        this.#isBase = isBase;
    }

    /**
     * Creates a reader for every class that a module exports and that may be a page object.
     *
     * @param pages - The module.
     * @param data - `PAGE_DATA` of `page-data.ts`, when there is one.
     * @param results - The folder for the results.
     * @returns The readers.
     */
    public static all(
        pages: TPageModule,
        data: Readonly<Record<string, unknown>>,
        results: string,
    ): readonly PageReader[] {
        const classes = Object.entries(pages).flatMap(([name, value]) =>
            // A generated file imports the class by its name, which a default export lacks.
            isPageClass(value) && name !== 'default' ? [{ name, value }] : [],
        );
        const readers = classes.map(({ name, value }) => {
            const settings = data[name];
            const isBase = classes.some((other) =>
                Object.prototype.isPrototypeOf.call(value, other.value),
            );
            return new PageReader(name, value, isRecord(settings) ? settings : {}, results, isBase);
        });
        mkdirSync(results, { recursive: true });
        const names = readers.map(({ name }) => name);
        writeFileSync(join(results, PAGE_NAMES_FILE), JSON.stringify(names), 'utf8');
        return readers;
    }

    /**
     * Looks at a page that has no page object yet, for `draft`.
     *
     * @param fixtures - The fixtures of the test.
     * @param request - Which page.
     * @param results - The folder for the result.
     */
    public static async look(
        fixtures: IPageTestFixtures,
        request: IPageAddressRequest,
        results: string,
    ): Promise<void> {
        await writeSeen(join(results, PAGE_LOOK_FILE), async () => lookAtPage(fixtures, request));
    }

    /**
     * Finds the pages that a page links to, for `draft --links`.
     *
     * @param fixtures - The fixtures of the test.
     * @param request - Which page.
     * @param results - The folder for the result.
     */
    public static async links(
        fixtures: IPageTestFixtures,
        request: IPageAddressRequest,
        results: string,
    ): Promise<void> {
        await writeSeen(join(results, PAGE_LINKS_FILE), async () => linkedPages(fixtures, request));
    }

    /**
     * Says who opens the page.
     *
     * @returns What to pass to `test.use`.
     */
    public use(): object {
        const { identity } = this.#settings;
        return identity === undefined ? {} : { identity };
    }

    /**
     * Reads what the class says, without opening the page.
     *
     * @param page - Any browser page.
     */
    public describe(page: Page): void {
        let description: IPageDescription;
        // Also known of a page that cannot be created here, such as one with a typed API.
        const { form, needsSignIn } = this.#settings;
        const hasForm = form !== undefined;
        try {
            const pageObject = new this.#pageClass(page);
            description = {
                parts: [...partsOf(pageObject).keys()],
                api: apiOf(pageObject),
                dataFrom: this.#settings.dataFrom,
                needsSignIn,
                hasForm,
                hasNoAddress: this.#hasNoAddress(pageObject, page),
            };
        } catch (error: unknown) {
            description = {
                parts: [],
                needsSignIn,
                hasForm,
                problem: error instanceof Error ? error.message : String(error),
            };
        }
        this.#write('description', description);
    }

    /**
     * Opens the page and notes what a visitor sees, also when its API has nothing to show or fails.
     *
     * @param fixtures - The fixtures of the test.
     */
    public async visit(fixtures: IPageTestFixtures): Promise<void> {
        let visit: IPageVisit;
        try {
            visit = await this.#visit(fixtures);
        } catch (error: unknown) {
            visit = { problem: error instanceof Error ? error.message : String(error) };
        }
        this.#write('visit', visit);
    }

    /**
     * Opens the page once more without the saved login, and notes what is no longer there. Call it after
     * {@link PageReader.visit}. It does nothing when nobody was signed in, or when `page-data.ts` already
     * says what needs a sign-in.
     *
     * @param fixtures - The fixtures of the test.
     */
    public async visitSignedOut(fixtures: IPageTestFixtures): Promise<void> {
        const seen = this.#seenSignedIn;
        if (seen === undefined || this.#settings.needsSignIn !== undefined) {
            return;
        }
        let visit: ISignedOutVisit;
        try {
            visit = await this.#compareSignedOut(fixtures, seen);
        } catch (error: unknown) {
            visit = { problem: error instanceof Error ? error.message : String(error) };
        }
        this.#write('signed-out', visit);
    }

    /**
     * Finds out what somebody without a sign-in does not see.
     *
     * @param fixtures - The fixtures of the test.
     * @param seen - The parts that somebody with a saved login saw.
     * @returns What they do not see, or why that is not known.
     */
    async #compareSignedOut(
        fixtures: IPageTestFixtures,
        seen: readonly string[],
    ): Promise<ISignedOutVisit> {
        const look = await lookSignedOut(this.#pageClass, fixtures, {
            name: this.name,
            settings: this.#settings,
            waitFor: () => seen,
        });
        if (look?.problem !== undefined) {
            return isRefusal(look.problem)
                ? { needsSignIn: true }
                : { problem: look.problem.message };
        }
        // Without parts, nothing tells what the page shows.
        if (look === undefined || seen.length === 0) {
            return {};
        }
        const missing = seen.filter((name) => !look.visible.includes(name));
        const isPartlyOpen = missing.length > 0 && missing.length < seen.length;
        return { needsSignIn: isPartlyOpen ? missing : missing.length > 0 };
    }

    /**
     * Whether nothing says where the page is, as for a component or a base class.
     *
     * @param pageObject - The page object.
     * @param page - Any browser page.
     * @returns `true` when neither the class nor `page-data.ts` does.
     */
    #hasNoAddress(pageObject: object, page: Page): boolean {
        if (this.#settings.open !== undefined) {
            return false;
        }
        const address = addressOf(pageObject, page);
        // The `goto()` of a base class goes where the others say.
        return address === undefined || (this.#isBase && address.path === undefined);
    }

    /**
     * Opens the page as it is, and then with an empty list and with a failing API.
     *
     * @param fixtures - The fixtures of the test.
     * @returns What was seen.
     */
    async #visit(fixtures: IPageTestFixtures): Promise<IPageVisit> {
        const isSignedIn = await hasSavedLogin(fixtures.web.page.context());
        const opened = await this.#open(fixtures);
        const { browser, page } = opened;
        const seen = await visibleParts(browser, page);
        const problem = opened.problem();
        const all = [...partsOf(page).keys()];
        const { dataFrom, hiddenAtFirst = [] } = this.#settings;
        const found = { parts: all, api: apiOf(page), dataFrom };
        if (problem !== undefined) {
            return { ...found, problem: problem.message, sentTo: problem.sentTo };
        }
        this.#seenSignedIn = isSignedIn ? seen : undefined;
        const unseen = all.filter((name) => !seen.includes(name));
        // Only what `page-data.ts` does not say yet.
        const hidden = unseen.filter((name) => !partIsListed(name, hiddenAtFirst));
        const isRead = dataFrom !== undefined || found.api?.methods.includes('get') === true;
        const endpoint = isRead ? endpointOf(this.#pageClass, dataFrom) : undefined;
        return endpoint === undefined
            ? { ...found, hidden }
            : {
                  ...found,
                  hidden,
                  ...(await this.#visitEmpty(fixtures, unseen)),
                  // Comes last, because its answers replace those before it.
                  ...(await this.#visitFailing(fixtures, endpoint, unseen)),
              };
    }

    /**
     * Opens the page.
     *
     * @param fixtures - The fixtures of the test.
     * @returns The page object, and what happened.
     */
    async #open(fixtures: IPageTestFixtures): Promise<IOpenedPage<object>> {
        const options = { name: this.name, settings: this.#settings, waitFor: () => [] };
        return openPage(this.#pageClass, fixtures, options);
    }

    /**
     * Opens the page with an empty list, unless `page-data.ts` names the part for that already.
     *
     * @param fixtures - The fixtures of the test.
     * @param unseen - The parts that were not visible before.
     * @returns The part that appeared, or why none could.
     */
    async #visitEmpty(
        fixtures: IPageTestFixtures,
        unseen: readonly string[],
    ): Promise<Pick<IPageVisit, 'hadNoList' | 'hadNothing' | 'wasNotAsked' | 'whenEmpty'>> {
        const { dataFrom, whenEmpty } = this.#settings;
        const found = listOf(fixtures.web.page, this.#pageClass, dataFrom);
        if (found === undefined || whenEmpty !== undefined) {
            return {};
        }
        const outcome = await emptyListsOf(fixtures.web.page, found.endpoint, found.list);
        const { browser, page } = await this.#open(fixtures);
        const shown = await visibleParts(browser, page);
        const { hadNoList, wasCalled, wasEmptied, wasEmptyBefore } = await outcome();
        if (wasEmptyBefore) {
            return { hadNothing: true };
        }
        return wasEmptied
            ? { whenEmpty: shown.find((name) => unseen.includes(name)) }
            : { hadNoList, wasNotAsked: !wasCalled };
    }

    /**
     * Opens the page with a failing API, unless `page-data.ts` names the part for that already.
     *
     * @param fixtures - The fixtures of the test.
     * @param endpoint - The endpoint.
     * @param unseen - The parts that were not visible before.
     * @returns The part that appeared, or that the page did not ask for its data.
     */
    async #visitFailing(
        fixtures: IPageTestFixtures,
        endpoint: string,
        unseen: readonly string[],
    ): Promise<Pick<IPageVisit, 'wasNotAsked' | 'whenApiFails'>> {
        if (this.#settings.whenApiFails !== undefined) {
            return {};
        }
        const wasCalled = await failRequestsTo(fixtures.web.page, endpoint);
        const { browser, page } = await this.#open(fixtures);
        const shown = await visibleParts(browser, page);
        return wasCalled()
            ? { wasNotAsked: false, whenApiFails: shown.find((name) => unseen.includes(name)) }
            : { wasNotAsked: true };
    }

    /**
     * Writes a result for the command to read.
     *
     * @param kind - What it is.
     * @param result - The result.
     */
    #write(
        kind: 'description' | 'signed-out' | 'visit',
        result: IPageDescription | IPageVisit | ISignedOutVisit,
    ): void {
        writeFileSync(
            join(this.#results, `${this.name}.${kind}.json`),
            JSON.stringify(result),
            'utf8',
        );
    }
}
