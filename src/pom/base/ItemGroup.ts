import type { Locator } from '@playwright/test';
import type { Element } from '../atoms/Element.ts';
import type { TAssertionOptions } from '../locator-options.ts';
import { expectSelection } from './group-state.ts';
import type { ISelectionGroup } from './group-state.ts';
import { assertConfigured, itemNamed, namesWhere } from './util.ts';

/**
 * The configured items of one component, such as the options of a listbox. It knows the component's
 * name and root, so that every check explains itself in the same way.
 *
 * @remarks
 * {@link ItemMapBuilder} creates it. Components keep it private, and expose the items themselves.
 *
 * @example
 * ```ts
 * await this.#group.named('cheese').select();
 * await this.#group.expectOnly({ state: 'selected' }, ['cheese']);
 * ```
 *
 * @typeParam TName - The configured item names.
 * @typeParam TItem - The element of each item.
 * @internal
 */
export class ItemGroup<TName extends string, TItem extends Element> {
    /** The item names, in configuration order. */
    public readonly names: readonly TName[];
    /** The component's class name, for messages. */
    readonly #component: string;
    /** The plural noun for the items, for messages. */
    readonly #noun: string;
    /** The component's root. */
    readonly #root: Locator;
    /** The items, by configured name. */
    readonly #items: Readonly<Record<TName, TItem>>;

    /**
     * Creates the group.
     *
     * @param component - The component's class name, such as `"Listbox"`.
     * @param noun - The plural noun for the items, such as `"options"`.
     * @param root - The component's root.
     * @param items - The items, by configured name.
     */
    public constructor(
        component: string,
        noun: string,
        root: Locator,
        items: Readonly<Record<TName, TItem>>,
    ) {
        this.#component = component;
        this.#noun = noun;
        this.#root = root;
        this.#items = items;
        // `Object.keys` loses the key type; the keys are exactly the configured names.
        this.names = Object.keys(items) as TName[];
    }

    /**
     * Looks up one item.
     *
     * @param name - The configured name.
     * @returns The item.
     * @throws `Error` If no item has that name. The message lists the configured names.
     */
    public named(name: TName): TItem {
        return itemNamed(this.#component, this.#items, name);
    }

    /**
     * Checks that names are configured, before anything is done with them.
     *
     * @param names - The names to check.
     * @throws `Error` If a name is not configured. The message lists the configured names.
     */
    public assertConfigured(names: readonly string[]): void {
        assertConfigured(this.#component, this.#items, names);
    }

    /**
     * Reads a state of every item at once.
     *
     * @param holds - Reads the state of one item.
     * @returns The names of the items for which it holds, in configuration order.
     */
    public async where(holds: (item: TItem) => Promise<boolean>): Promise<TName[]> {
        return await namesWhere(this.names, async (name) => await holds(this.#items[name]));
    }

    /**
     * Asserts that exactly the expected items are on, and no other configured item is. See
     * {@link expectSelection}.
     *
     * @param how - Which state to read, and whether an item may be missing from the page.
     * @param expected - The one name, or every name, expected to be on. Order does not matter.
     * @param options - How long to retry each check.
     */
    public async expectOnly(
        how: Pick<ISelectionGroup<TName>, 'allowMissing' | 'state'>,
        expected: TName | readonly TName[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                ...how,
                component: this.#component,
                root: this.#root,
                noun: this.#noun,
                names: this.names,
                locate: (name) => this.#items[name].locator,
            },
            expected,
            options,
        );
    }
}
