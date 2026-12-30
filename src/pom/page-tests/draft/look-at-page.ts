// Looks at a page for `draft`: opens it, and finds what a page object could name. It never clicks or
// types.

import type { Locator, Page } from '@playwright/test';
import {
    namePattern,
    type ILinkedPage,
    type IPageArea,
    type IPageLook,
    type IPageLookProblem,
    type IRoleQuery,
} from '../../../lib/page-draft.ts';
import type { TAriaRole } from '../../atoms/types.ts';
import { findLinks } from '../links/find-links.ts';
import { openPage } from '../open-page.ts';
import type { IPageTestFixtures } from '../types.ts';
import { PartFinder, type IFoundPart } from './find-parts.ts';
import { readSnapshot } from './snapshot.ts';

/** How long to wait for a page to stop loading. Some never do. */
const LOADING_TIME = 5000;

/** The most parts in one area. A page object with more is hard to use. */
const MOST_PARTS = 20;

/** The most things to ask the page about in one area. Some pages have thousands of links. */
const MOST_QUESTIONS = 2 * MOST_PARTS;

/** The roles that `textInput` finds by one name. */
const TEXT_ROLES: readonly string[] = ['textbox', 'searchbox', 'spinbutton'];

/**
 * Which page to look at.
 *
 * @internal
 */
export interface IPageAddressRequest {
    /** The address, as the user typed it. */
    readonly address: string;
    /** The `baseURL` of the config. */
    readonly baseURL: string | undefined;
}

/**
 * Shortens an address to the path that a page object should have, so that it works wherever the site
 * runs.
 *
 * @param request - The address and the `baseURL`.
 * @returns The path, or the address itself when it is not below the `baseURL`.
 */
function pathBelowBase(request: IPageAddressRequest): string {
    const { address, baseURL } = request;
    // A config can set an empty one, as with a variable that is missing.
    if (baseURL === undefined || !URL.canParse(baseURL) || !/^https?:/iu.test(address)) {
        return address;
    }
    const base = new URL(baseURL);
    const url = new URL(address);
    const folder = base.pathname.replace(/[^/]*$/u, '');
    if (url.origin !== base.origin || !url.pathname.startsWith(folder)) {
        return address;
    }
    const rest = `${url.pathname.slice(folder.length)}${url.search}${url.hash}`;
    return folder === '/' ? `/${rest}` : `./${rest}`;
}

/**
 * Finds elements by role and name.
 *
 * @param root - Where to look.
 * @param query - The role and the name.
 * @returns The elements.
 */
function find(root: Locator | Page, query: IRoleQuery): Locator {
    const { role, name, piece, level } = query;
    // The role comes from Playwright's own snapshot.
    return root.getByRole(role as TAriaRole, {
        ...(level === undefined ? {} : { level }),
        ...(name === undefined
            ? {}
            : piece === undefined
              ? { name, exact: true }
              : { name: new RegExp(namePattern(name, piece), 'u') }),
    });
}

/**
 * Counts what the page object would find.
 *
 * @param root - Where to look.
 * @param query - The role and the name.
 * @returns How many elements there are.
 */
async function countOf(root: Page | Locator, query: IRoleQuery): Promise<number> {
    const roles = TEXT_ROLES.includes(query.role) ? TEXT_ROLES : [query.role];
    const counts = await Promise.all(
        roles.map(async (role) => find(root, { ...query, role }).count()),
    );
    return counts.reduce((sum, count) => sum + count, 0);
}

/**
 * Finds a way to name something that matches nothing else, and the form that it is in.
 *
 * @param page - The browser page.
 * @param found - What was found in the snapshot.
 * @returns It, to be looked up in its area only if need be, or `undefined` when even that finds more.
 */
async function pinDown(page: Page, found: IFoundPart): Promise<IFoundPart | undefined> {
    const { area, part } = found;
    if ((await countOf(page, part)) === 1) {
        // A form without a name is no landmark, so the snapshot does not show it.
        const isInForm =
            area.role === 'main' &&
            (await find(page, part).and(page.locator('form *')).count()) === 1;
        return isInForm ? { part, area: { role: 'form' } } : found;
    }
    if (found.fromPage === true) {
        return undefined;
    }
    const inside = find(page, area);
    return (await inside.count()) === 1 && (await countOf(inside, part)) === 1
        ? { area, part: { ...part, within: area } }
        : undefined;
}

/**
 * Puts what was found together by area.
 *
 * @param parts - What was found.
 * @returns The groups, in the order of the page.
 */
function byArea(parts: readonly IFoundPart[]): readonly (readonly IFoundPart[])[] {
    const groups = new Map<string, IFoundPart[]>();
    for (const found of parts) {
        const { role, name, piece } = found.area;
        const key = JSON.stringify([role, name, piece]);
        groups.set(key, [...(groups.get(key) ?? []), found]);
    }
    return [...groups.values()];
}

/**
 * Keeps the first things of each area.
 *
 * @param finder - Counts the others.
 * @param parts - What was found.
 * @param most - How many to keep.
 * @returns What is left, by area.
 */
function firstOfEach(
    finder: PartFinder,
    parts: readonly IFoundPart[],
    most: number,
): readonly (readonly IFoundPart[])[] {
    return byArea(parts).map((group) => {
        finder.leaveOut('tooMany', group.length - most);
        return group.slice(0, most);
    });
}

/**
 * Scopes all parts to the same landmark when it keeps duplicates apart and every part is there.
 *
 * @param page - The browser page.
 * @param area - The landmark and its candidate parts.
 * @returns The draft area, with whole-section scoping where it is safe.
 */
async function scopeArea(page: Page, area: IPageArea): Promise<IPageArea> {
    const { parts, ...root } = area;
    if (!parts.some(({ within }) => within !== undefined)) {
        return area;
    }
    // A part that already needs the scope has established that the landmark is unique.
    const inside = find(page, root);
    const matches = await Promise.all(
        parts.map(async (part) => part.within !== undefined || (await countOf(inside, part)) === 1),
    );
    return matches.every(Boolean)
        ? { ...root, scoped: true, parts: parts.map((part) => ({ ...part, within: undefined })) }
        : area;
}

/**
 * Keeps what the page object can tell apart.
 *
 * @param page - The browser page.
 * @param finder - What was found in the snapshot, which counts what is left out.
 * @returns The areas and their parts.
 */
async function nameable(page: Page, finder: PartFinder): Promise<readonly IPageArea[]> {
    // The same name twice in one area cannot be told apart, so ask about it once.
    const different = new Map(finder.found.map((found) => [JSON.stringify(found), found]));
    finder.leaveOut('ambiguous', finder.found.length - different.size);
    const asked = firstOfEach(finder, [...different.values()], MOST_QUESTIONS).flat();
    const answers = await Promise.all(asked.map(async (found) => pinDown(page, found)));
    const pinned = answers.filter((found) => found !== undefined);
    finder.leaveOut('ambiguous', answers.length - pinned.length);
    const areas = firstOfEach(finder, pinned, MOST_PARTS).flatMap((group) => {
        const [first] = group;
        const parts = group.map(({ part }) => part);
        return first === undefined ? [] : [{ ...first.area, parts }];
    });
    return await Promise.all(areas.map(async (area) => scopeArea(page, area)));
}

/**
 * Opens a page and waits until it stops loading.
 *
 * @param fixtures - The fixtures of the test.
 * @param request - Which page.
 * @returns The browser page, or why it cannot be seen.
 * @throws Whatever opening the page throws, such as a navigation error.
 */
async function openAddress(
    fixtures: IPageTestFixtures,
    request: IPageAddressRequest,
): Promise<{ readonly browser: Page } | { readonly failure: IPageLookProblem }> {
    /** Stands in for the page object that is yet to be written. */
    class NewPage {
        /** Where it is. */
        public readonly path = request.address;
        /** The browser page. */
        public readonly page: Page;

        /**
         * Creates it.
         *
         * @param page - The browser page.
         */
        public constructor(page: Page) {
            this.page = page;
        }
    }
    const { browser, problem } = await openPage(NewPage, fixtures, {
        name: 'The page',
        settings: {},
        waitFor: () => [],
    });
    await browser.waitForLoadState('networkidle', { timeout: LOADING_TIME }).catch(() => {
        // A page that keeps loading is looked at as it is.
    });
    const failure = problem();
    if (failure !== undefined) {
        const { sentTo, status, message } = failure;
        return { failure: { sentTo, status, problem: message } };
    }
    return { browser };
}

/**
 * Opens a page and lists what a page object could name on it.
 *
 * @param fixtures - The fixtures of the test.
 * @param request - Which page.
 * @returns What is on it, or why it cannot be seen.
 * @throws Whatever opening the page throws, such as a navigation error.
 *
 * @internal
 */
export async function lookAtPage(
    fixtures: IPageTestFixtures,
    request: IPageAddressRequest,
): Promise<IPageLook | IPageLookProblem> {
    const opened = await openAddress(fixtures, request);
    if ('failure' in opened) {
        return opened.failure;
    }
    const { browser } = opened;
    const finder = new PartFinder(readSnapshot(await browser.locator('body').ariaSnapshot()));
    const areas = await nameable(browser, finder);
    return { path: pathBelowBase(request), areas, leftOut: finder.leftOut };
}

/**
 * Opens a page and lists the pages of the same site that it links to.
 *
 * @param fixtures - The fixtures of the test.
 * @param request - Which page.
 * @returns The pages, in the order of the links, or why the page cannot be seen.
 * @throws Whatever opening the page throws, such as a navigation error.
 *
 * @internal
 */
export async function linkedPages(
    fixtures: IPageTestFixtures,
    request: IPageAddressRequest,
): Promise<readonly ILinkedPage[] | IPageLookProblem> {
    const opened = await openAddress(fixtures, request);
    if ('failure' in opened) {
        return opened.failure;
    }
    const links = await findLinks(opened.browser);
    return links
        .filter(({ kind }) => kind === 'link')
        .map(({ address, label }) => ({
            address: pathBelowBase({ address, baseURL: request.baseURL }),
            label,
        }));
}
