// Finds out whether a page scrolls sideways on a small screen, and what makes it do so.

import type { Page } from '@playwright/test';

/**
 * The width of a small screen, in CSS pixels. WCAG 1.4.10 asks for this one: it is that of a small
 * phone, and of a laptop on which somebody zooms in to 400%.
 *
 * @internal
 */
export const SMALL_SCREEN_WIDTH = 320;

/** The height of a small screen. Only the width matters. */
const SMALL_SCREEN_HEIGHT = 640;

/** How many elements to name. One is often enough to find the mistake. */
const MOST_NAMED = 3;

/** Where an element is on the screen. */
interface IBox {
    /** Its left edge. */
    readonly left: number;
    /** Its right edge. */
    readonly right: number;
}

/** What is used of an element in the browser. */
interface IBrowserElement {
    /** The name of its tag. */
    readonly tagName: string;
    /** Its `id`. */
    readonly id: string;
    /** Its classes. */
    readonly classList: Iterable<string>;
    /** The width inside its borders and scrollbar. */
    readonly clientWidth: number;
    /** The width of what is inside it. */
    readonly scrollWidth: number;
    /** The element around it. */
    readonly parentElement: IBrowserElement | null;
    /** The text and the elements directly inside it. */
    readonly childNodes: Iterable<{
        /** What it is: 3 for text. */
        readonly nodeType: number;
    }>;
    /** Whether another element is inside it, or is the same one. */
    readonly contains: (other: IBrowserElement) => boolean;
    /** Measures it. */
    readonly getBoundingClientRect: () => IBox;
}

/** What is used of the browser itself. */
interface IBrowserGlobals {
    /** How far the page is scrolled sideways. */
    readonly scrollX: number;
    /** The document. */
    readonly document: {
        /** The `html` element. */
        readonly documentElement: IBrowserElement;
        /** The element that scrolls the page. */
        readonly scrollingElement: IBrowserElement | null;
        /** The `body` element. */
        readonly body: IBrowserElement;
        /** Finds elements. */
        readonly querySelectorAll: (selector: string) => Iterable<IBrowserElement>;
        /** Creates a range, which can measure text. */
        readonly createRange: () => {
            /** Makes the range hold one node. */
            readonly selectNode: (node: object) => void;
            /** Measures it. */
            readonly getBoundingClientRect: () => IBox;
        };
    };
    /** Reads the styles of an element. */
    readonly getComputedStyle: (element: IBrowserElement) => {
        /** The direction of its text. */
        readonly direction: string;
        /** What happens to what sticks out sideways. */
        readonly overflowX: string;
        /** How it is placed. */
        readonly position: string;
    };
    /** Calls back before the next frame is drawn. */
    readonly requestAnimationFrame: (callback: () => void) => void;
}

/**
 * Makes the screen small, as when a visitor zooms in to 400%.
 *
 * @param page - The browser page.
 *
 * @internal
 */
export async function makeScreenSmall(page: Page): Promise<void> {
    await page.setViewportSize({ width: SMALL_SCREEN_WIDTH, height: SMALL_SCREEN_HEIGHT });
}

/**
 * Finds what makes a page scroll sideways. What scrolls in a box of its own, such as a wide table or a
 * map, is fine, and so is what the page cuts off.
 *
 * @param page - The browser page, with a small screen.
 * @returns A line for each element that sticks out, or one for the page when no element does. None when
 * the page cannot be scrolled sideways.
 *
 * @internal
 */
export async function findSidewaysScroll(page: Page): Promise<readonly string[]> {
    // The browser gets only this function, so everything that it uses is inside it.
    return page.evaluate(
        async ({ smallWidth, mostNamed }) => {
            const browser = globalThis as unknown as IBrowserGlobals;
            const { document } = browser;
            const { body, documentElement: root } = document;
            const nextFrame = async (): Promise<void> =>
                new Promise((resolve) => {
                    browser.requestAnimationFrame(() => {
                        resolve();
                    });
                });
            // A page may adapt itself with a script, which draws in the next frame.
            await nextFrame();
            await nextFrame();

            const scroller = document.scrollingElement ?? root;
            // A scrollbar takes some of the width, but only on some systems.
            const limit = Math.max(scroller.clientWidth, smallWidth);
            const extra = Math.round(scroller.scrollWidth - limit);
            const ofRoot = browser.getComputedStyle(root).overflowX;
            // Without a value of its own, the page takes that of its body.
            const ofPage = ofRoot === 'visible' ? browser.getComputedStyle(body).overflowX : ofRoot;
            // One pixel can be a matter of rounding.
            if (extra <= 1 || ofPage === 'hidden' || ofPage === 'clip') {
                return [];
            }

            const isRightToLeft = browser.getComputedStyle(root).direction === 'rtl';
            const beyond = ({ left, right }: IBox): number =>
                isRightToLeft ? -(left + browser.scrollX) : right + browser.scrollX - limit;
            const sticksOut = (box: IBox): boolean => beyond(box) > 1;
            const isFixed = (element: IBrowserElement): boolean =>
                browser.getComputedStyle(element).position === 'fixed';
            // Whether it does not count for the width of the page.
            const isContained = (element: IBrowserElement): boolean => {
                if (isFixed(element)) {
                    return true;
                }
                let outer = element.parentElement;
                while (outer !== null && outer !== body && outer !== root) {
                    if (browser.getComputedStyle(outer).overflowX !== 'visible' || isFixed(outer)) {
                        return true;
                    }
                    outer = outer.parentElement;
                }
                return false;
            };
            const nameOf = ({ tagName, id, classList }: IBrowserElement): string =>
                [
                    tagName.toLowerCase(),
                    ...(id === '' ? [] : [`#${id}`]),
                    ...[...classList].slice(0, 2).map((name) => `.${name}`),
                ].join('');

            const elements = [...document.querySelectorAll('body, body *')];
            const boxes = elements.flatMap((element) => {
                const box = element.getBoundingClientRect();
                return sticksOut(box) ? [{ element, by: beyond(box) }] : [];
            });
            // A long word sticks out of an element that is not too wide itself.
            const texts = elements.flatMap((element) =>
                [...element.childNodes].flatMap((node) => {
                    if (node.nodeType !== 3 || sticksOut(element.getBoundingClientRect())) {
                        return [];
                    }
                    const range = document.createRange();
                    range.selectNode(node);
                    const box = range.getBoundingClientRect();
                    return sticksOut(box) ? [{ element, by: beyond(box) }] : [];
                }),
            );
            const lines = [...boxes, ...texts]
                // What is inside an element that is too wide is often not to blame.
                .filter(
                    ({ element }) =>
                        !boxes.some(
                            (box) => box.element !== element && box.element.contains(element),
                        ),
                )
                .filter(({ element }) => !isContained(element))
                .sort((one, other) => other.by - one.by)
                .slice(0, mostNamed)
                .map(
                    ({ element, by }) =>
                        `${nameOf(element)} sticks out by ${String(Math.round(by))} pixels`,
                );
            return lines.length > 0 ? lines : [`the page is ${String(extra)} pixels too wide`];
        },
        { smallWidth: SMALL_SCREEN_WIDTH, mostNamed: MOST_NAMED },
    );
}
