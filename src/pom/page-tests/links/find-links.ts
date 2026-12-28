// Finds the links and images of an open page that lead to its own site.

import type { Page } from '@playwright/test';

/** The most of a link's text that a message repeats. */
const LABEL_LENGTH = 40;

/**
 * A link or an image on a page.
 *
 * @internal
 */
export interface IFoundLink {
    /** Whether a visitor follows it or sees it. */
    readonly kind: 'image' | 'link';
    /** Its whole address, without a fragment. */
    readonly address: string;
    /** What a visitor reads there, for messages. */
    readonly label: string;
}

/** What is used of an element in the browser. */
interface IBrowserElement {
    /** The name of its tag. */
    readonly localName: string;
    /** Its text, and that of everything in it. */
    readonly textContent: string | null;
    /** For an image: the address that the browser chose. */
    readonly currentSrc?: string;
    /** For an image: whether the browser is done with it. */
    readonly complete?: boolean;
    /** For an image: its own width, which is 0 while there is no picture. */
    readonly naturalWidth?: number;
    /** Reads an attribute. */
    readonly getAttribute: (name: string) => string | null;
}

/** What is used of the browser itself. */
interface IBrowserGlobals {
    /** The document. */
    readonly document: {
        /** What the addresses in it start from. */
        readonly baseURI: string;
    };
    /** Where the browser is. */
    readonly location: {
        /** The address. */
        readonly href: string;
        /** Its site. */
        readonly origin: string;
    };
}

/**
 * Reads the links and images among elements. It runs in the browser.
 *
 * @param elements - The elements.
 * @param length - The most of a text to keep.
 * @returns Those on the same site that say more than the page itself.
 */
function readLinks(elements: readonly IBrowserElement[], length: number): IFoundLink[] {
    const { document, location } = globalThis as unknown as IBrowserGlobals;
    const [here] = location.href.split('#');

    const targetOfImage = (image: IBrowserElement): string | null => {
        // The browser has shown that this one works.
        const isShown = image.complete === true && image.naturalWidth !== 0;
        const source = image.currentSrc === '' ? undefined : image.currentSrc;
        return isShown ? null : (source ?? image.getAttribute('src'));
    };

    const targetOfLink = (link: IBrowserElement): string | null => {
        // A script sends these with another method, so there may be nothing to read.
        const method = link.getAttribute('data-method') ?? link.getAttribute('data-turbo-method');
        return (method ?? 'get').toLowerCase() === 'get' ? link.getAttribute('href') : null;
    };

    // The address without its fragment, when it is on this site and not this page.
    const addressOf = (target: string | null): string | undefined => {
        const text = target?.trim() ?? '';
        if (text === '' || !URL.canParse(text, document.baseURI)) {
            return undefined;
        }
        const url = new URL(text, document.baseURI);
        url.hash = '';
        const isOwn = url.origin === location.origin && url.protocol.startsWith('http');
        return isOwn && url.href !== here ? url.href : undefined;
    };

    const labelOf = (...texts: readonly (string | null)[]): string => {
        const label = texts.find((text) => text !== null && text.trim() !== '') ?? '';
        return label.trim().replace(/\s+/gu, ' ').slice(0, length);
    };

    return elements.flatMap((element) => {
        const isImage = element.localName === 'img';
        const address = addressOf(isImage ? targetOfImage(element) : targetOfLink(element));
        const text = isImage ? element.getAttribute('alt') : element.textContent;
        return address === undefined
            ? []
            : [
                  {
                      kind: isImage ? ('image' as const) : ('link' as const),
                      address,
                      label: labelOf(text, element.getAttribute('aria-label')),
                  },
              ];
    });
}

/**
 * Finds the links and images of a page that lead to its own site. A link to a place on the same page is
 * left out, and so is an image that the browser already shows.
 *
 * @param page - The browser page.
 * @returns What was found, in the order of the page.
 *
 * @internal
 */
export async function findLinks(page: Page): Promise<readonly IFoundLink[]> {
    return page.locator('a[href], area[href], img').evaluateAll(readLinks, LABEL_LENGTH);
}
