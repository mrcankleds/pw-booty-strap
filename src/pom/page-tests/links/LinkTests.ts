// What the generated test of links and images calls.

import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { IUiLinkOptions } from '../../../define-config.ts';
import { ignoredUiLinks } from '../../../lib/settings/index.ts';
import { skipTest } from '../../../lib/skip-test.ts';
import { escapeRegExp } from '../../../lib/values/index.ts';
import { TAGS } from '../../../tags.ts';
import { openPage } from '../open-page.ts';
import { isPageClass, type TPageClass } from '../page-class.ts';
import type { TPageUse } from '../PageTests.ts';
import type { IAnyPageSettings, IPageTestFixtures, TPageModule } from '../types.ts';
import { askAddress, meansBroken, type IAnswer } from './ask-address.ts';
import { findLinks, type IFoundLink } from './find-links.ts';

/** The most addresses that one test asks for. */
const MOST_ADDRESSES = 200;

/** How many addresses are asked for at the same time. */
const AT_ONCE = 8;

/** How long to wait for a page to stop loading, because a list may bring more links. */
const LOADING_TIME = 5000;

/** The longest value in a query that a message repeats. A longer one may be a token. */
const LONGEST_VALUE = 12;

/**
 * An address that pages link to or show.
 *
 * @public
 */
export interface ILink {
    /** Whether a visitor follows it or sees it. */
    readonly kind: 'image' | 'link';
    /** The whole address. */
    readonly address: string;
    /** What a visitor reads there. */
    readonly label: string;
    /** The names of the page objects that have it. */
    readonly pages: readonly string[];
}

/** A page object to look for links on. */
interface ILinkedPage {
    /** The name that it is exported with. */
    readonly name: string;
    /** Its class. */
    readonly pageClass: TPageClass;
    /** What `page-data.ts` says about it. */
    readonly settings: IAnyPageSettings;
}

/**
 * Notes something in the report that does not make the test fail.
 *
 * @param description - What to note.
 */
function note(description: string): void {
    test.info().annotations.push({ type: 'links', description });
}

/**
 * Shows an address in a message, without values that may be secret.
 *
 * @param address - The address.
 * @returns Its path and query.
 */
function shown(address: string): string {
    const { pathname, searchParams } = new URL(address);
    const query = [...searchParams]
        .map(([name, value]) => `${name}=${value.length > LONGEST_VALUE ? '…' : value}`)
        .join('&');
    return query === '' ? pathname : `${pathname}?${query}`;
}

/**
 * Writes a path the way that people do, such as `/über-uns` for `/%C3%BCber-uns`.
 *
 * @param path - The path, as an address has it.
 * @returns The same path, or the path as it is when it cannot be read.
 */
function readable(path: string): string {
    try {
        return decodeURI(path);
    } catch {
        return path;
    }
}

/**
 * Makes a test for a path from a pattern in which `*` stands for any text.
 *
 * @param pattern - The pattern.
 * @returns A function that tells whether an address has such a path, with or without its query.
 */
function matcherOf(pattern: string): (address: string) => boolean {
    const text = pattern.split('*').map(escapeRegExp).join('.*');
    const expression = new RegExp(`^${text}$`, 'u');
    return (address) => {
        const { pathname, search } = new URL(address);
        return [pathname, `${pathname}${search}`].some(
            (path) => expression.test(path) || expression.test(readable(path)),
        );
    };
}

/**
 * Names the visitor of a test.
 *
 * @param identity - Who opens the pages, by kind, such as `{ ui: 'courier' }`.
 * @param others - Who opens the pages of the other tests.
 * @returns The names, with their kinds when another visitor has the same names. Empty for the default.
 */
function visitorOf(identity: unknown, others: readonly unknown[]): string {
    const namesOf = (one: unknown): string =>
        [...new Set(Object.values<unknown>({ ...(one ?? {}) }))].join(' and ');
    const names = namesOf(identity);
    const kinds = Object.keys({ ...(identity ?? {}) }).join(' and ');
    return others.some((other) => namesOf(other) === names) ? `${names} (${kinds})` : names;
}

/**
 * Whether an image got a page as its answer. A site that has one page for every address answers with
 * that page for a missing image too.
 *
 * @param link - The link.
 * @param answer - What its site answered.
 * @returns `true` when it did.
 */
function isPageForImage(link: ILink, answer: IAnswer): boolean {
    const isPage = answer.status === 200 && answer.contentType.startsWith('text/html');
    // Somebody who is sent on may see a sign-in page, and that says nothing about the image.
    return link.kind === 'image' && isPage && !answer.wasSentOn;
}

/**
 * Says what is wrong with a link or an image.
 *
 * @param link - The link.
 * @param answer - What its site answered.
 * @returns The problem, or `undefined` when there is none.
 */
function problemOf(link: ILink, answer: IAnswer): string | undefined {
    const isPage = isPageForImage(link, answer);
    if (!isPage && !meansBroken(answer.status)) {
        return undefined;
    }
    const [first = '', ...others] = link.pages;
    const where = others.length === 0 ? first : `${first} (and ${String(others.length)} more)`;
    const what = `${link.kind === 'image' ? 'shows' : 'links to'} ${shown(link.address)}`;
    const name = link.label === '' ? '' : ` (${link.label})`;
    const reply = isPage ? 'a page and not an image' : String(answer.status);
    return `${where} ${what}${name}, which answers ${reply}`;
}

/**
 * Does something for every item, a few at a time.
 *
 * @typeParam TItem - An item.
 * @typeParam TResult - What comes of it.
 * @param items - The items.
 * @param action - What to do.
 * @returns The results, in the order of the items.
 */
async function forEachFew<TItem, TResult>(
    items: readonly TItem[],
    action: (item: TItem) => Promise<TResult>,
): Promise<readonly TResult[]> {
    const results: TResult[] = [];
    const waiting = items.entries();
    await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
            // They share one iterator, so each takes the next item that nobody has.
            for (const [index, item] of waiting) {
                results[index] = await action(item);
            }
        }),
    );
    return results;
}

/**
 * The generated test that the links and images on the pages of one visitor work.
 *
 * @remarks
 * It opens each page object, and then asks for every address on the same site once. It asks as somebody
 * who is not signed in, and only to read, so that a link that signs out or deletes does nothing.
 *
 * @typeParam TIdentity - Who can open the pages, in a project that has identities.
 *
 * @public
 */
export class LinkTests<TIdentity = unknown> {
    /** The title of the test. */
    public readonly title: string;
    /** The page objects, in the order to open them. */
    readonly #pages: readonly ILinkedPage[];
    /** Who opens them. */
    readonly #identity: TIdentity | undefined;
    /** Tells which addresses to leave alone. */
    readonly #ignored: readonly ((address: string) => boolean)[];

    /**
     * Creates the test of one visitor.
     *
     * @param pages - The page objects.
     * @param identity - Who opens them, or `undefined` for the default.
     * @param visitor - What the title calls them, or nothing for the default.
     * @param options - What to leave alone.
     */
    private constructor(
        pages: readonly ILinkedPage[],
        identity: TIdentity | undefined,
        visitor: string,
        options: IUiLinkOptions,
    ) {
        this.title = `Links and images work${visitor === '' ? '' : ` for ${visitor}`}`;
        // One with its own way to open may sign in, and so change what the others show.
        this.#pages = pages.toSorted(
            (one, other) =>
                Number(one.settings.open !== undefined) - Number(other.settings.open !== undefined),
        );
        this.#identity = identity;
        this.#ignored = (options.ignore ?? []).map(matcherOf);
    }

    /**
     * Creates a test for each visitor that `page-data.ts` names, and one for the default.
     *
     * @typeParam TIdentity - Who can open the pages.
     * @param pages - The page objects, by name.
     * @param data - `PAGE_DATA` of `page-data.ts`. A page with `links: false` is left out.
     * @param options - What to leave alone.
     * @returns The tests. Most projects have one.
     */
    public static all<TIdentity = unknown>(
        pages: TPageModule,
        data: Readonly<Record<string, IAnyPageSettings<TIdentity> | undefined>>,
        options: IUiLinkOptions = { ignore: ignoredUiLinks() },
    ): readonly LinkTests<TIdentity>[] {
        const visitors = new Map<string, ILinkedPage[]>();
        for (const [name, pageClass] of Object.entries(pages)) {
            const settings = data[name] ?? {};
            if (isPageClass(pageClass) && settings.links !== false) {
                const key = JSON.stringify(settings.identity ?? {});
                const known = visitors.get(key) ?? [];
                visitors.set(key, [...known, { name, pageClass, settings }]);
            }
        }
        const groups = [...visitors.values()].map((group) => {
            const [first] = group;
            return { group, identity: data[first?.name ?? '']?.identity };
        });
        return groups.map(({ group, identity }, index) => {
            // Playwright refuses a file in which two tests have the same title.
            const others = groups.toSpliced(index, 1).map((other) => other.identity);
            return new LinkTests(group, identity, visitorOf(identity, others), options);
        });
    }

    /**
     * Says who opens the pages. They sign in once, and every test uses that saved login.
     *
     * @returns What to pass to `test.use`.
     */
    public use(): TPageUse<TIdentity> {
        // Without an identity, the default of the project stays.
        return this.#identity === undefined ? {} : { identity: this.#identity };
    }

    /**
     * Lists the tags of the test.
     *
     * @returns The tags.
     */
    public tags(): string[] {
        return [TAGS.layer.ui, TAGS.run.noChanges, TAGS.generated];
    }

    /**
     * Opens each page object, and collects the links and images that lead to its own site.
     *
     * @remarks
     * A page that does not open is noted in the report and left out: its own tests say what is wrong.
     *
     * @param fixtures - The fixtures of the test.
     * @returns Each address once.
     * @throws What opening the first page threw, when none of them opens.
     */
    public async collect(fixtures: IPageTestFixtures): Promise<readonly ILink[]> {
        const { timeout } = test.info();
        // As long as the pages would get with a test each, and once more for the addresses.
        test.setTimeout(timeout * (this.#pages.length + 1));

        const found = new Map<string, ILink>();
        const problems: Error[] = [];
        for (const page of this.#pages) {
            const links = await this.#linksOf(page, fixtures).catch((error: unknown) => {
                problems.push(error instanceof Error ? error : new Error(String(error)));
                note(`${page.name} did not open, so its links and images were not checked.`);
                return [];
            });
            for (const { kind, address, label } of links) {
                const key = `${kind} ${address}`;
                const pages = new Set([...(found.get(key)?.pages ?? []), page.name]);
                found.set(key, {
                    kind,
                    address,
                    label: found.get(key)?.label ?? label,
                    pages: [...pages],
                });
            }
        }
        const [problem] = problems;
        if (problem !== undefined && problems.length === this.#pages.length) {
            throw problem;
        }
        return [...found.values()].filter(
            ({ address }) => !this.#ignored.some((isIgnored) => isIgnored(address)),
        );
    }

    /**
     * Asks for each address, and checks that there is something. `401` and `403` are fine, because the
     * address exists. `404`, `410`, and `500` and above are not.
     *
     * @remarks
     * Some sites answer every address with the same page, also one that does not exist. Links cannot be
     * checked there, so only the images are. The test is skipped when that leaves nothing.
     *
     * @param links - The links and images, as {@link LinkTests.collect} gave them.
     */
    public async expectToWork(links: readonly ILink[]): Promise<void> {
        if (links.length === 0) {
            skipTest('The pages have no links or images of their own site to check.');
        }
        const origins = [...new Set(links.map(({ address }) => new URL(address).origin))];
        const answered = await forEachFew(origins, async (origin) => this.#answersAll(origin));
        const vague = new Set(origins.filter((_origin, index) => answered[index] === true));
        const checkable = links.filter(
            ({ kind, address }) => kind === 'image' || !vague.has(new URL(address).origin),
        );
        const reason = `${[...vague].join(' and ')} gives a visitor without a sign-in the same answer for an address that does not exist, so links there cannot be checked.`;
        if (vague.size > 0 && checkable.length === 0) {
            skipTest(reason);
        }
        if (vague.size > 0) {
            note(reason);
        }
        const asked = checkable.slice(0, MOST_ADDRESSES);
        if (asked.length < checkable.length) {
            note(
                `Checked the first ${String(asked.length)} addresses. ${String(checkable.length - asked.length)} more were left out.`,
            );
        }
        const problems = await forEachFew(asked, async (link) => {
            const answer = await askAddress(link.address);
            if (answer === undefined) {
                note(`${shown(link.address)} gave no answer in time, so it was not checked.`);
                return undefined;
            }
            return problemOf(link, answer);
        });
        expect(
            problems.filter((problem) => problem !== undefined),
            'Every link and image should lead somewhere. If one is meant to answer like this, add its path to `ui: { links: { ignore: […] } }` in your Playwright config and run `pw-booty-strap generate-ui` again.',
        ).toEqual([]);
    }

    /**
     * Opens a page object and reads its links and images.
     *
     * @param page - The page object.
     * @param fixtures - The fixtures of the test.
     * @returns What was found.
     * @throws An `Error` when this is not the page that was asked for.
     */
    async #linksOf(page: ILinkedPage, fixtures: IPageTestFixtures): Promise<readonly IFoundLink[]> {
        const { name, pageClass, settings } = page;
        const hidden = settings.hiddenAtFirst ?? [];
        const opened = await openPage(pageClass, fixtures, {
            name,
            settings,
            waitFor: (all) => all.filter((part) => !hidden.includes(part)),
        });
        await opened.browser
            .waitForLoadState('networkidle', { timeout: LOADING_TIME })
            .catch(() => {
                // A page that keeps loading is looked at as it is.
            });
        const problem = opened.problem();
        if (problem !== undefined) {
            throw new Error(problem.message);
        }
        return findLinks(opened.browser);
    }

    /**
     * Finds out whether a site answers an address that does not exist as if it did.
     *
     * @param origin - The site.
     * @returns `true` when it does, or when it asks everybody to sign in first.
     */
    async #answersAll(origin: string): Promise<boolean> {
        const base = test.info().project.use.baseURL;
        const isBase = base !== undefined && new URL(base).origin === origin;
        const nothing = new URL(`no-such-page-${randomUUID()}`, isBase ? base : origin).href;
        const answer = await askAddress(nothing);
        return answer !== undefined && !meansBroken(answer.status);
    }
}
