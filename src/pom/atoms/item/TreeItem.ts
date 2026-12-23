import { expect, type Locator } from '@playwright/test';
import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';
import type { TActionOptions, TAssertionOptions } from '../../locator-options.ts';

/** The attribute that reports whether a tree item is expanded. */
const EXPANDED_ATTRIBUTE = 'aria-expanded';
/** The attribute that reports whether a tree item is selected. */
const SELECTED_ATTRIBUTE = 'aria-selected';
/**
 * Where actions click, relative to the item's top-left corner: inside the item's own first row,
 * so the click never lands on a nested `group` of child items.
 */
const OWN_ROW_POSITION = { x: 4, y: 4 } as const;

/**
 * A semantic wrapper for an element with the `treeitem` role.
 *
 * @remarks
 * A parent item has `aria-expanded`; a leaf has none. The `is*` methods read once and do not
 * retry, whereas the `expect*` methods, and the assertions inside the actions, retry until they
 * pass or time out. A parent item usually contains its child `group`, so its centre can be a
 * child; actions therefore click near the item's top-left corner, on its own row. When only part
 * of the item toggles it, as in a tree of links, pass that part as `toggleControl`.
 *
 * @example
 * ```ts
 * const src = new TreeItem(page.getByRole('treeitem', { name: 'src' }));
 * await src.expand();
 * await new TreeItem(page.getByRole('treeitem', { name: 'index.ts' })).select();
 * ```
 *
 * @public
 */
export class TreeItem extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'treeitem';

    /**
     * Creates a tree item wrapper for one Playwright locator.
     *
     * @param locator - The tree item locator to wrap.
     * @param toggleControl - What `expand`, `collapse` and `toggle` click, when it is not the item
     * itself. `select` always clicks the item.
     */
    public constructor(
        locator: Locator,
        private readonly toggleControl?: Locator,
    ) {
        super(locator);
    }

    /**
     * Reports whether the item is currently expanded.
     *
     * @returns `true` if `aria-expanded` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the item does not exist in time.
     */
    public async isExpanded(): Promise<boolean> {
        return (await this.locator.getAttribute(EXPANDED_ATTRIBUTE)) === 'true';
    }

    /**
     * Reports whether the item is a leaf, that is, has no `aria-expanded` attribute.
     *
     * @returns `true` for a leaf.
     * @throws A Playwright `TimeoutError` if the item does not exist in time.
     */
    public async isLeaf(): Promise<boolean> {
        return (await this.locator.getAttribute(EXPANDED_ATTRIBUTE)) === null;
    }

    /**
     * Expands the item; does not click if it is already expanded.
     *
     * @throws A Playwright `TimeoutError` if the item is not actionable in time, or an assertion
     * error if it is still collapsed at the timeout.
     */
    public async expand(): Promise<void> {
        if (!(await this.isExpanded())) {
            await this.toggle();
        }
        await this.expectExpanded();
    }

    /**
     * Collapses the item; does not click if it is already collapsed.
     *
     * @throws A Playwright `TimeoutError` if the item is not actionable in time, or an assertion
     * error if it is still expanded at the timeout.
     */
    public async collapse(): Promise<void> {
        if (await this.isExpanded()) {
            await this.toggle();
        }
        await this.expectCollapsed();
    }

    /**
     * Clicks the item, or its toggle control when it has one, flipping its expanded state.
     *
     * @param options - Playwright's options for the action, such as `timeout` or `force`.
     * @throws A Playwright `TimeoutError` if the item is not actionable in time.
     */
    public async toggle(options?: TActionOptions<'click'>): Promise<void> {
        if (this.toggleControl === undefined) {
            await this.activate(options);
        } else {
            await this.toggleControl.click(options);
        }
    }

    /**
     * Asserts that the item is expanded, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-expanded` is still not `"true"` at the timeout.
     */
    public async expectExpanded(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(EXPANDED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the item is collapsed, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-expanded` is still not `"false"` at the timeout.
     */
    public async expectCollapsed(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(EXPANDED_ATTRIBUTE, 'false', options);
    }

    /**
     * Reports whether the item is currently selected.
     *
     * @returns `true` if `aria-selected` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the item does not exist in time.
     */
    public async isSelected(): Promise<boolean> {
        return (await this.locator.getAttribute(SELECTED_ATTRIBUTE)) === 'true';
    }

    /**
     * Clicks the item, then asserts that it is selected.
     *
     * @throws A Playwright `TimeoutError` if the item is not actionable in time, or an assertion
     * error if it is still not selected at the timeout.
     */
    public async select(): Promise<void> {
        await this.activate();
        await this.expectSelected();
    }

    /**
     * Asserts that the item is selected, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still not `"true"` at the timeout.
     */
    public async expectSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the item is not selected, retrying until it is not or the timeout passes.
     *
     * @remarks
     * A missing `aria-selected` attribute counts as not selected.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still `"true"` at the timeout.
     */
    public async expectNotSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }

    /**
     * Clicks the item on its own row rather than at its centre, which may be a child item.
     *
     * @param options - Playwright's options for the click. A `position` replaces the default.
     */
    private async activate(options?: TActionOptions<'click'>): Promise<void> {
        await this.locator.click({ position: OWN_ROW_POSITION, ...options });
    }
}
