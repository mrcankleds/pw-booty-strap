// Goes through a page with the Tab key, as somebody without a mouse does, and finds what that misses.

import type { Locator, Page } from '@playwright/test';

/** The most times that Tab is pressed. A page with more stops is of no use to anybody. */
const MOST_STOPS = 1000;

/** Where the page keeps the elements that had the focus, while the test goes through it. */
const VISITED = 'pw-booty-strap.visited';

/** What is used of an element in the browser. */
interface IBrowserElement {
    /** The name of its tag. */
    readonly tagName: string;
    /** Its `id`. */
    readonly id: string;
    /** Its classes. */
    readonly classList: Iterable<string>;
    /** Its place in the order of Tab. Below zero, it has none. */
    readonly tabIndex: number;
    /** The group of a radio button. */
    readonly name?: string;
    /** What is hidden inside a custom element. */
    readonly shadowRoot: IBrowserRoot | null;
    /** Finds the document that it is in, or the hidden part of a custom element. */
    readonly getRootNode: () => {
        /** That custom element. */
        readonly host?: IBrowserElement;
    };
    /** Whether a selector matches it. */
    readonly matches: (selector: string) => boolean;
    /** Finds the nearest element that matches, from this one outwards. */
    readonly closest: (selector: string) => IBrowserElement | null;
    /** Whether another element is inside it, or is the same one. */
    readonly contains: (other: IBrowserElement) => boolean;
    /** Where it is on the screen. None when it is not shown. */
    readonly getClientRects: () => { readonly length: number };
}

/** A document, or what is hidden inside a custom element. */
interface IBrowserRoot {
    /** The element that has the focus. */
    readonly activeElement: IBrowserElement | null;
    /** Finds elements. */
    readonly querySelectorAll: (selector: string) => Iterable<IBrowserElement>;
}

/** Where the focus went. */
interface IStop {
    /**
     * What happened: it reached another element, or left the page, or came back to the element that it
     * started from, or to a later one, which only a page that holds on to the focus does.
     */
    readonly went: 'on' | 'out' | 'round' | 'stuck';
    /** The element, by its tag, `id` and classes. */
    readonly name: string;
}

/**
 * What a visitor without a mouse finds.
 *
 * @internal
 */
export interface ITabTour {
    /** The names of the parts that Tab does not reach. */
    readonly missed: readonly string[];
    /** The element that the focus cannot leave, if there is one. */
    readonly stuckAt: string | undefined;
}

/**
 * Presses Tab once.
 *
 * @param page - The browser page.
 * @returns Where the focus went.
 */
async function pressTab(page: Page): Promise<IStop> {
    await page.keyboard.press('Tab');
    // The browser gets only this function, so everything that it uses is inside it.
    return page.evaluate((key): IStop => {
        const { document } = globalThis as unknown as { readonly document: IBrowserRoot };
        const visited = Reflect.get(globalThis, key) as IBrowserElement[];
        const focused = (root: IBrowserRoot): IBrowserElement | null => {
            const inner = root.activeElement?.shadowRoot;
            return (inner ? focused(inner) : null) ?? root.activeElement;
        };
        const nameOf = ({ tagName, id, classList }: IBrowserElement): string =>
            [
                tagName.toLowerCase(),
                ...(id === '' ? [] : [`#${id}`]),
                ...[...classList].slice(0, 2).map((each) => `.${each}`),
            ].join('');
        // Whether Tab has somewhere else to go. The other radio buttons of a group are no such place.
        const hasOthers = (element: IBrowserElement): boolean =>
            [...document.querySelectorAll('a[href], button, input, select, textarea')].some(
                (other) =>
                    other.tabIndex >= 0 &&
                    other.getClientRects().length > 0 &&
                    !other.matches(':disabled, [inert] *') &&
                    !(element.matches('[type="radio"]') && other.name === element.name) &&
                    !element.contains(other),
            );
        const wentTo = (element: IBrowserElement): IStop['went'] => {
            const position = visited.indexOf(element);
            if (position === -1) {
                visited.push(element);
                return 'on';
            }
            // The focus moves on inside a frame, which cannot be seen from here.
            if (element.tagName === 'IFRAME' && position === visited.length - 1) {
                return 'on';
            }
            // On a page with one stop, the focus comes back to it. With others, it never left.
            const neverLeft = visited.length === 1 && hasOthers(element);
            return position === 0 && !neverLeft ? 'round' : 'stuck';
        };
        const element = focused(document);
        return element === null || ['BODY', 'HTML'].includes(element.tagName)
            ? { went: 'out', name: '' }
            : { went: wentTo(element), name: nameOf(element) };
    }, VISITED);
}

/**
 * Whether Tab reached a part, or need not.
 *
 * @param part - The part.
 * @returns `false` for a control that a visitor can use with a mouse only.
 */
async function isReached(part: Locator): Promise<boolean> {
    if (!(await part.isVisible())) {
        return true;
    }
    return part.evaluate((node: object, key) => {
        const element = node as IBrowserElement;
        const visited = Reflect.get(globalThis, key) as readonly IBrowserElement[] | undefined;
        const widgets =
            'button checkbox combobox link menuitem menuitemcheckbox menuitemradio option radio searchbox slider spinbutton switch tab textbox treeitem';
        const isControl = element.matches(
            [
                'a, button, input, select, textarea, summary',
                ...widgets.split(' ').map((role) => `[role="${role}"]`),
            ].join(', '),
        );
        const isOff = element.matches(':disabled, [aria-disabled="true"], [inert], [inert] *');
        // Parts of a frame are in another document, which has no list.
        if (!isControl || isOff || visited === undefined) {
            return true;
        }
        // In these, Tab stops once and the arrow keys do the rest.
        const group = element.closest(
            '[role="grid"], [role="listbox"], [role="menu"], [role="menubar"], [role="radiogroup"], [role="tablist"], [role="toolbar"], [role="tree"], [role="treegrid"]',
        );
        // The focus may be in the hidden part of a custom element, which then counts as well.
        const stops = visited.flatMap((stop) => {
            const all = [stop];
            let { host } = stop.getRootNode();
            while (host !== undefined) {
                all.push(host);
                ({ host } = host.getRootNode());
            }
            return all;
        });
        return stops.some(
            (stop) =>
                element.contains(stop) ||
                group?.contains(stop) === true ||
                (element.matches('[type="radio"]') &&
                    stop.matches('[type="radio"]') &&
                    stop.name === element.name),
        );
    }, VISITED);
}

/**
 * Goes through a page with the Tab key until the focus comes round again.
 *
 * @param page - The browser page.
 * @param parts - The parts of the page object, by name.
 * @returns What that misses.
 *
 * @internal
 */
export async function tabThrough(
    page: Page,
    parts: ReadonlyMap<string, Locator>,
): Promise<ITabTour> {
    await page.evaluate((key) => {
        Reflect.set(globalThis, key, []);
    }, VISITED);
    let timesOut = 0;
    let stuckAt: string | undefined;
    for (let presses = 0; presses < MOST_STOPS; presses += 1) {
        const { went, name } = await pressTab(page);
        timesOut += went === 'out' ? 1 : 0;
        if (went === 'stuck') {
            stuckAt = name;
        }
        // Some browsers leave the page after its last stop, and then start again at the top.
        if (went === 'round' || went === 'stuck' || timesOut > 1) {
            break;
        }
    }
    const missed: string[] = [];
    for (const [name, part] of parts) {
        if (!(await isReached(part))) {
            missed.push(name);
        }
    }
    return { missed, stuckAt };
}
