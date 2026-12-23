import type { Locator } from '@playwright/test';
import { TreeItem } from '../../atoms/item/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import {
    ExpandableItemsComponent,
    expectSelection,
    ItemMapBuilder,
    itemNamed,
    namesWhere,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TInferableConfig,
    TConfigItems,
} from '../../base/index.ts';
import type { ITreeViewConfig, TTreeViewLocators } from './types.ts';

/** Builds a tree view's `items` map as tree items, honouring a configured `toggle`. */
const ITEMS = new ItemMapBuilder<ITreeViewConfig, 'items', TreeItem, 'Item'>({
    owner: 'TreeView',
    key: 'items',
    role: 'treeitem',
    suffix: 'Item',
    create: (locator, config) => new TreeItem(locator, config.toggle?.(locator)),
});

/**
 * A tree view: a hierarchy of expandable and selectable items (WAI-ARIA APG).
 *
 * @remarks
 * The root has `role="tree"`; each item has `role="treeitem"`, parents carry `aria-expanded`, and
 * children sit in a nested `role="group"`. Items may be named at any depth, so a flat `items` map
 * describes the whole tree.
 *
 * A string item is matched as an exact accessible name, and a regular expression matches part
 * of it. Playwright computes a parent item's name
 * from its own label only, not from its nested group, so `'src'` matches the `src` folder and not
 * `src index.ts`. If your markup does put the children's text inside the item's name (for example
 * through `aria-labelledby`), give the item a locator or resolver instead of a string.
 *
 * Items inside a collapsed parent are hidden or not rendered at all, and Playwright's role queries
 * skip hidden elements, so such an item cannot be found until its ancestors are expanded: expand
 * them first, or use {@link TreeView.expandPath}. An item that cannot currently be found counts as
 * neither expanded nor selected, even if the widget remembers its state: `expanded` and
 * `selectedNames` omit it, and {@link TreeView.expectSelected} fails if it is asked for and does
 * not require it to be unselected otherwise. Actions wait for the new state.
 *
 * The per-item methods are inherited from {@link ExpandableItemsComponent}: `expand`, `collapse` and
 * `toggle` click the item, and `collapseAll` collapses every expanded item that can be found. An
 * expanded item inside an ancestor that the call has just collapsed is hidden, so it is skipped
 * rather than clicked.
 *
 * Actions click near the item's top-left corner, on its own row. When only part of an item
 * expands it, as in a navigation tree whose items are links, set `toggle` to that part: `expand`,
 * `collapse` and `toggle` click it, while `select` still clicks the item.
 *
 * @typeParam TConfig - The tree view configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const files = new TreeView(page.getByRole('tree', { name: 'Files' }), {
 *     items: { src: 'src', index: 'index.ts' },
 * });
 * await files.expandPath('src');
 * await files.select('index');
 * await files.expectSelected('index');
 * ```
 *
 * @public
 */
export class TreeView<TConfig extends ITreeViewConfig> extends ExpandableItemsComponent<
    TConfigItemName<TConfig>,
    TTreeViewLocators<TConfig>
> {
    /** The tree items, by configured item name. */
    public readonly items: TRoleElements<TConfigItems<TConfig>, TreeItem>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The item names, in configuration order. */
    protected readonly names: readonly TConfigItemName<TConfig>[];

    /**
     * Creates a tree view from its container and its item names.
     *
     * @param root - The locator for the tree (or an element that contains it).
     * @param config - The items, and optional extra elements.
     * @throws If two locator names collide.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ITreeViewConfig>);
    public constructor(root: Locator, config: TInferableConfig<ITreeViewConfig, ITreeViewConfig>) {
        const maps = ITEMS.build<TConfig>(root, config);
        super(root, maps.locators);
        this.items = maps.items;
        this.elements = maps.elements;
        this.names = maps.names;
    }

    /**
     * Expands each named item in the order given, so ancestors can open the items below them.
     *
     * @param names - The items to expand, outermost first.
     */
    public async expandPath(...names: TConfigItemName<TConfig>[]): Promise<void> {
        for (const name of names) {
            await this.expand(name);
        }
    }

    /**
     * Selects one item by clicking it, and waits for it to become selected.
     *
     * @param name - The item name.
     */
    public async select(name: TConfigItemName<TConfig>): Promise<void> {
        await this.item(name).select();
    }

    /**
     * Reports whether one item is selected right now, without retrying.
     *
     * @param name - The item name.
     * @returns `true` if the item has `aria-selected="true"`.
     */
    public async isSelected(name: TConfigItemName<TConfig>): Promise<boolean> {
        return await this.item(name).isSelected();
    }

    /**
     * Lists the items that are selected right now, without retrying.
     *
     * @remarks
     * An item that cannot currently be found, such as one inside a collapsed parent, is omitted.
     *
     * @returns The selected item names, in configuration order.
     */
    public async selectedNames(): Promise<TConfigItemName<TConfig>[]> {
        return await namesWhere(
            this.names,
            async (name) => (await this.isPresent(name)) && (await this.isSelected(name)),
        );
    }

    /**
     * Asserts that exactly the given items are selected and no other configured item is, retrying
     * until it holds.
     *
     * @remarks
     * The tree's root must be on the page, so an empty list passes only for a tree with nothing
     * selected. Each given item is waited for, so it must be rendered: expand its ancestors first.
     * Any other item that cannot be found, such as one inside a collapsed parent, counts as not
     * selected. The items are read together, and looked for again on each retry. To check one item
     * whatever the others are, use `items.<name>.expectSelected()`.
     *
     * @example
     * ```ts
     * await files.expectSelected('index');
     * await files.expectSelected(['index', 'readme']);
     * await files.expectSelected([]); // nothing is selected
     * ```
     *
     * @param names - A configured item name, or several in any order.
     * @param options - How long to retry each check.
     * @throws An assertion error if the tree is missing or the selection differs at the timeout.
     */
    public async expectSelected(
        names: TConfigItemName<TConfig> | readonly TConfigItemName<TConfig>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                component: 'TreeView',
                root: this.root,
                noun: 'items',
                state: 'selected',
                names: this.names,
                locate: (name) => this.items[name].locator,
                allowMissing: true,
            },
            names,
            options,
        );
    }

    /**
     * Returns one tree item.
     *
     * @param name - The item name.
     * @returns The tree item element.
     */
    protected item(name: TConfigItemName<TConfig>): TreeItem {
        return itemNamed('TreeView', this.items, name);
    }
}
