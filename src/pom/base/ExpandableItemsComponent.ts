import { expect, type Locator } from '@playwright/test';
import type { TActionOptions, TAssertionOptions } from '../locator-options.ts';
import { BaseComponent } from './BaseComponent.ts';
import { namesWhere } from './util.ts';

/**
 * An item that expands and collapses, such as a `DisclosureButton` or a `TreeItem`.
 *
 * @public
 */
export interface IExpandableItem {
    /** The item's own locator. */
    readonly locator: Locator;
    /** Expands the item if it is collapsed, and waits for it to open. */
    readonly expand: () => Promise<void>;
    /** Collapses the item if it is expanded, and waits for it to close. */
    readonly collapse: () => Promise<void>;
    /** Clicks the item's control, flipping its state. */
    readonly toggle: (options?: TActionOptions<'click'>) => Promise<void>;
    /** Reports `aria-expanded="true"` right now, without retrying. */
    readonly isExpanded: () => Promise<boolean>;
    /** Asserts that the item is expanded, retrying until the timeout. */
    readonly expectExpanded: (options?: TAssertionOptions) => Promise<void>;
    /** Asserts that the item is collapsed, retrying until the timeout. */
    readonly expectCollapsed: (options?: TAssertionOptions) => Promise<void>;
}

/**
 * A component made of named items that each expand and collapse, such as an accordion or a tree.
 *
 * @remarks
 * Subclasses supply the item names and how to find each item; every per-item action and the
 * whole-component listings are shared. Actions wait for the new state.
 *
 * @example
 * ```ts
 * import type { Locator } from '@playwright/test';
 * import { DisclosureButton, ExpandableItemsComponent } from 'pw-booty-strap/pom';
 *
 * type TQuestion = 'shipping' | 'returns';
 *
 * class Faq extends ExpandableItemsComponent<TQuestion, Record<TQuestion, Locator>> {
 *     protected readonly names: readonly TQuestion[] = ['shipping', 'returns'];
 *
 *     public constructor(root: Locator) {
 *         super(root, {
 *             shipping: root.getByRole('button', { name: 'Shipping' }),
 *             returns: root.getByRole('button', { name: 'Returns' }),
 *         });
 *     }
 *
 *     protected item(name: TQuestion): DisclosureButton {
 *         return new DisclosureButton(this.locators[name]);
 *     }
 * }
 *
 * const faq = new Faq(page.getByTestId('faq'));
 * await faq.expand('shipping');
 * await faq.expectCollapsed('returns');
 * await faq.collapseAll();
 * ```
 *
 * @typeParam TName - The configured item names.
 * @typeParam TLocators - The raw locators the component exposes.
 * @public
 */
export abstract class ExpandableItemsComponent<
    TName extends string,
    TLocators extends object,
> extends BaseComponent<TLocators> {
    /** The item names, in configuration order. */
    protected abstract readonly names: readonly TName[];

    /**
     * Expands one item, clicking it only if it is collapsed.
     *
     * @param name - The item name.
     */
    public async expand(name: TName): Promise<void> {
        await this.item(name).expand();
    }

    /**
     * Collapses one item, clicking it only if it is expanded.
     *
     * @param name - The item name.
     */
    public async collapse(name: TName): Promise<void> {
        await this.item(name).collapse();
    }

    /**
     * Clicks one item's control, flipping its expanded state.
     *
     * @param name - The item name.
     * @param options - Playwright's options for the click.
     */
    public async toggle(name: TName, options?: TActionOptions<'click'>): Promise<void> {
        await this.item(name).toggle(options);
    }

    /**
     * Reports whether one item is expanded right now, without retrying.
     *
     * @param name - The item name.
     * @returns `true` if the item has `aria-expanded="true"`.
     */
    public async isExpanded(name: TName): Promise<boolean> {
        return await this.item(name).isExpanded();
    }

    /**
     * Asserts that one item is expanded, retrying until it is or the timeout passes.
     *
     * @param name - The item name.
     * @param options - How long to retry.
     */
    public async expectExpanded(name: TName, options?: TAssertionOptions): Promise<void> {
        await this.item(name).expectExpanded(options);
    }

    /**
     * Asserts that one item is collapsed, retrying until it is or the timeout passes.
     *
     * @param name - The item name.
     * @param options - How long to retry.
     */
    public async expectCollapsed(name: TName, options?: TAssertionOptions): Promise<void> {
        await this.item(name).expectCollapsed(options);
    }

    /**
     * Lists the items that are expanded right now, without retrying. Items that cannot currently
     * be found are omitted.
     *
     * @returns The expanded item names, in configuration order.
     */
    public async expanded(): Promise<TName[]> {
        return await namesWhere(
            this.names,
            async (name) => (await this.isPresent(name)) && (await this.isExpanded(name)),
        );
    }

    /**
     * Collapses every expanded item. An item hidden by an ancestor collapsed earlier in the same
     * call is skipped rather than clicked. Waits first for at least one item to be on the page, so
     * that items which have not rendered yet are not mistaken for collapsed ones.
     *
     * @throws An assertion error if no configured item appears in time.
     */
    public async collapseAll(): Promise<void> {
        const [first, ...rest] = this.names.map((name) => this.item(name).locator);
        if (first !== undefined) {
            await expect(
                rest.reduce((all, item) => all.or(item), first).first(),
                `None of the items appeared, so there is nothing to collapse: ${this.names.join(', ')}`,
            ).toBeAttached();
        }
        for (const name of await this.expanded()) {
            if (await this.isPresent(name)) {
                await this.collapse(name);
            }
        }
    }

    /**
     * Reports whether one item can be found right now, that is, is attached and not hidden (an item
     * inside a collapsed tree parent is hidden).
     *
     * @param name - The item name.
     * @returns `true` if the item's locator matches at least one element.
     */
    protected async isPresent(name: TName): Promise<boolean> {
        return (await this.item(name).locator.count()) > 0;
    }

    /**
     * Returns one item.
     *
     * @param name - The item name.
     * @returns The item.
     */
    protected abstract item(name: TName): IExpandableItem;
}
