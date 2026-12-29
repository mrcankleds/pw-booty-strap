// Chooses what a draft names from a snapshot: controls, headings and tables, by the area they are in.

import type { IPagePart, IRoleQuery, TLeftOutReason } from '../../../lib/page-draft.ts';
import { stableName } from './names.ts';
import type { ISnapshotNode } from './snapshot.ts';

/** The fields, whose labels may have a number in them. */
const FIELDS: ReadonlySet<string> = new Set([
    'textbox',
    'searchbox',
    'spinbutton',
    'checkbox',
    'radio',
    'switch',
    'slider',
    'combobox',
]);

/** Everything else that has a name of its own. */
const NAMED: ReadonlySet<string> = new Set(['button', 'link', 'tab', 'menuitem', 'heading']);

/** The areas of a page. `region` and `form` are landmarks only when they have a name. */
const AREAS: ReadonlySet<string> = new Set([
    'banner',
    'navigation',
    'main',
    'search',
    'form',
    'region',
    'complementary',
    'contentinfo',
    'dialog',
    'alertdialog',
]);

/** The areas where a list holds the site's own links, and not its data. */
const SITE_AREAS: ReadonlySet<string> = new Set(['banner', 'navigation', 'contentinfo']);

/** What holds data, one item after another. */
const COLLECTIONS: ReadonlySet<string> = new Set([
    'feed',
    'grid',
    'listbox',
    'log',
    'table',
    'tree',
    'treegrid',
]);

/** The most options that a dropdown is drafted with. A longer list is data. */
const MOST_OPTIONS = 10;

/** The area for everything that is in no other. */
const WHOLE_PAGE: IRoleQuery = { role: 'main' };

/**
 * Something that a draft may name, once the page confirms that nothing else has the same name.
 *
 * @internal
 */
export interface IFoundPart {
    /** The area that it is in. */
    readonly area: IRoleQuery;
    /** The part. */
    readonly part: IPagePart;
    /** Whether its area is the fallback for elements outside a landmark. */
    readonly fromPage?: true;
}

/** Where the search is in the snapshot. */
interface IPlace {
    /** The innermost area. */
    readonly area: IRoleQuery;
    /** Whether it is inside one of many alike. */
    readonly isRepeated: boolean;
}

/**
 * Lists every element inside another.
 *
 * @param node - The element.
 * @returns What is in it, at any depth, in the order of the page.
 */
function descendants(node: ISnapshotNode): readonly ISnapshotNode[] {
    return node.children.flatMap((child) => [child, ...descendants(child)]);
}

/**
 * Collects what a draft may name, and counts what it may not.
 *
 * @internal
 */
export class PartFinder {
    /** What was found, in the order of the page. */
    public readonly found: IFoundPart[] = [];
    /** How many things were left out, by reason. */
    readonly #leftOut = new Map<TLeftOutReason, number>();

    /**
     * Looks through a page.
     *
     * @param nodes - Its outermost elements.
     */
    public constructor(nodes: readonly ISnapshotNode[]) {
        this.#visitAll(nodes, { area: WHOLE_PAGE, isRepeated: false });
    }

    /**
     * How many things were left out.
     *
     * @returns The numbers, by reason.
     */
    public get leftOut(): Readonly<Partial<Record<TLeftOutReason, number>>> {
        return Object.fromEntries(this.#leftOut);
    }

    /**
     * Counts things that are left out.
     *
     * @param reason - Why.
     * @param count - How many.
     */
    public leaveOut(reason: TLeftOutReason, count = 1): void {
        if (count > 0) {
            this.#leftOut.set(reason, (this.#leftOut.get(reason) ?? 0) + count);
        }
    }

    /**
     * Looks at elements that are side by side, and at what is in them.
     *
     * @param nodes - The elements.
     * @param place - Where they are.
     */
    #visitAll(nodes: readonly ISnapshotNode[], place: IPlace): void {
        const articles = nodes.filter(({ role }) => role === 'article').length;
        for (const node of nodes) {
            const isItem =
                node.role === 'list'
                    ? !SITE_AREAS.has(place.area.role)
                    : COLLECTIONS.has(node.role) || (node.role === 'article' && articles > 1);
            this.#visit(node, place);
            const { role, name } = node;
            const isArea = AREAS.has(role) && !place.isRepeated;
            this.#visitAll(node.children, {
                area: isArea ? { role, ...stableName(name, false) } : place.area,
                isRepeated: place.isRepeated || isItem,
            });
        }
    }

    /**
     * Looks at one element.
     *
     * @param node - The element.
     * @param place - Where it is.
     */
    #visit(node: ISnapshotNode, place: IPlace): void {
        if (node.role === 'table') {
            this.#addTable(node, place);
        } else if (FIELDS.has(node.role) || NAMED.has(node.role)) {
            this.#addNamed(node, place);
        }
    }

    /**
     * Adds a table that has column headers.
     *
     * @param node - The table.
     * @param place - Where it is.
     */
    #addTable(node: ISnapshotNode, place: IPlace): void {
        if (place.isRepeated) {
            this.leaveOut('repeated');
            return;
        }
        const columns = descendants(node).flatMap(({ role, name }) => {
            const stable = role === 'columnheader' ? stableName(name, false) : undefined;
            return stable?.name === undefined || stable.piece !== undefined ? [] : [stable.name];
        });
        const name = node.name === '' ? {} : stableName(node.name, false);
        if (name === undefined) {
            this.leaveOut('changing');
        } else if (columns.length > 0) {
            const part = { role: 'table', ...name, items: [...new Set(columns)] };
            this.#addPart(place, part);
        }
    }

    /**
     * Adds a control or a heading.
     *
     * @param node - The element.
     * @param place - Where it is.
     */
    #addNamed(node: ISnapshotNode, place: IPlace): void {
        const { role, name, level } = node;
        if (place.isRepeated) {
            this.leaveOut('repeated');
        } else if (role === 'heading' && level === 1) {
            // Its text is often data, such as the name of a product, and nothing needs it.
            this.#addPart(place, { role, level });
        } else if (!/[\p{L}\p{N}]/u.test(name)) {
            // Nothing, or only an icon.
            this.leaveOut('unnamed');
        } else {
            const stable = stableName(name, FIELDS.has(role));
            if (stable === undefined) {
                this.leaveOut('changing');
            } else {
                const items = role === 'combobox' ? this.#optionsOf(node) : undefined;
                this.#addPart(place, { role, ...stable, items });
            }
        }
    }

    /**
     * Records where a candidate was found, distinguishing a main landmark from the fallback group.
     *
     * @param place - Where the candidate was found.
     * @param part - The candidate.
     */
    #addPart(place: IPlace, part: IPagePart): void {
        const { area } = place;
        this.found.push(area === WHOLE_PAGE ? { area, part, fromPage: true } : { area, part });
    }

    /**
     * Lists the options of a native dropdown.
     *
     * @param node - The dropdown.
     * @returns The options, or `undefined` unless there are a few and all can be written down.
     */
    #optionsOf(node: ISnapshotNode): readonly string[] | undefined {
        const options = node.children.filter(({ role }) => role === 'option');
        const names = options.flatMap(({ name }) => {
            const stable = stableName(name, false);
            return stable?.name === undefined || stable.piece !== undefined ? [] : [stable.name];
        });
        const isWhole = names.length === options.length && new Set(names).size === names.length;
        return isWhole && names.length > 0 && names.length <= MOST_OPTIONS ? names : undefined;
    }
}
