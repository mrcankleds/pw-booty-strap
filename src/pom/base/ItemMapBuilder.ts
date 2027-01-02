import type { Locator } from '@playwright/test';
import type { Element } from '../atoms/Element.ts';
import type {
    IRoleMapOptions,
    TElementInstances,
    TRoleDefinitions,
    TRoleElements,
} from '../atoms/types.ts';
import { createRoleMap } from '../atoms/util.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TItemLocators,
} from './types.ts';
import { ItemGroup } from './ItemGroup.ts';
import { createExtraElements } from './util.ts';
import { assertUniqueLocatorNames, namedSources } from './locator-names.ts';
import type { TLocatorNameSource } from './locator-names.ts';

/**
 * The widest configuration with a role-keyed item map under `TKey` and the shared
 * `elements` map.
 *
 * @internal
 */
export type TItemsConfig<TKey extends string> = IElementsConfig &
    Readonly<Partial<Record<TKey, TRoleDefinitions>>>;

/**
 * Per-instance options for {@link ItemMapBuilder.build}.
 *
 * @internal
 */
export interface IItemMapBuildOptions {
    /** The locator items are resolved within, such as a tab list; defaults to the component root. */
    readonly scope?: Locator;
    /** Locator names the component exposes besides items and elements, checked for collisions. */
    readonly extra?: readonly TLocatorNameSource[];
}

/**
 * How a component builds its item map: the owning component, the configuration key, and the role
 * options that `createRoleMap` uses.
 *
 * @internal
 */
export interface IItemMapSpec<
    TBase,
    TKey extends string,
    TItem extends Element,
    TSuffix extends string,
> extends Omit<IRoleMapOptions<TItem, TSuffix>, 'create'> {
    /** The component name used in error messages, such as `"Accordion"`. */
    readonly owner: string;
    /** The configuration property that holds the items. */
    readonly key: TKey;
    /** Creates the semantic element for each resolved item, with access to the whole configuration. */
    readonly create: (locator: Locator, config: TBase) => TItem;
}

/**
 * The typed maps an {@link ItemMapBuilder} builds from one configuration.
 *
 * @internal
 */
export interface IItemMaps<
    TConfig,
    TKey extends string,
    TItem extends Element,
    TSuffix extends string,
> {
    /** The semantic items, by configured name. */
    readonly items: TRoleElements<TConfigItems<TConfig, TKey>, TItem>;
    /** The generic elements, by configured name. */
    readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /**
     * Every item (`<name><TSuffix>`) and element locator, ready for the base-class constructor.
     */
    readonly locators: TItemLocators<
        TConfigItems<TConfig, TKey>,
        TSuffix,
        TConfigElements<TConfig>
    >;
    /** The items as one group, which looks them up and checks them by name. */
    readonly group: ItemGroup<TConfigItemName<TConfig, TKey>, TItem>;
}

/**
 * Builds the item map, `elements` map and locators of every component with a
 * role-keyed item map, and checks that no two locator names collide.
 *
 * @remarks
 * Declare one builder per component as a module constant and call {@link ItemMapBuilder.build} from
 * the constructor. This is the only place that narrows a runtime configuration to the inferred
 * `TConfig`, so components stay free of casts.
 *
 * @example
 * ```ts
 * const ITEMS = new ItemMapBuilder<IAccordionConfig, 'items', DisclosureButton, 'Trigger'>({
 *     owner: 'Accordion',
 *     key: 'items',
 *     role: 'button',
 *     suffix: 'Trigger',
 *     create: (locator) => new DisclosureButton(locator),
 * });
 * const maps = ITEMS.build<TConfig>(root, config);
 * ```
 *
 * @typeParam TBase - The component's widest configuration.
 * @typeParam TKey - The configuration property that holds the items.
 * @typeParam TItem - The semantic element created for each item.
 * @typeParam TSuffix - The suffix appended to each item name in the locators.
 * @internal
 */
export class ItemMapBuilder<
    TBase extends TItemsConfig<TKey>,
    TKey extends string,
    TItem extends Element,
    TSuffix extends string,
> {
    /** What to build, fixed for every instance of the component. */
    private readonly spec: IItemMapSpec<TBase, TKey, TItem, TSuffix>;

    /**
     * Fixes how the component's items are built.
     *
     * @param spec - The owner, configuration key, role, suffix and item factory.
     */
    public constructor(spec: IItemMapSpec<TBase, TKey, TItem, TSuffix>) {
        this.spec = spec;
    }

    /**
     * Builds the typed maps for one configuration.
     *
     * @typeParam TConfig - The configuration inferred by the component's constructor.
     * @param root - The component root that elements are resolved within.
     * @param config - The runtime configuration `TConfig` was inferred from.
     * @param options - Where items are resolved and which other locator names the component exposes.
     * @returns The items, elements, their locators and the items as a group.
     * @throws If an item name is reserved or two locator names collide.
     */
    public build<TConfig extends TBase>(
        root: Locator,
        config: TBase,
        options: IItemMapBuildOptions = {},
    ): IItemMaps<TConfig, TKey, TItem, TSuffix> {
        const { owner, key, create, ...roleOptions } = this.spec;
        const definitions: TRoleDefinitions | undefined = config[key];
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames(owner, [
            ...(options.extra ?? []),
            ...namedSources(key, definitions, roleOptions.suffix),
            ...extra.sources,
        ]);
        // `TConfig` is inferred from this same runtime configuration, so its maps match these values.
        const itemMap = createRoleMap<TConfigItems<TConfig, TKey>, TItem, TSuffix>(
            options.scope ?? root,
            (definitions ?? {}) as TConfigItems<TConfig, TKey>,
            { ...roleOptions, create: (locator) => create(locator, config) },
        );
        return {
            items: itemMap.elements,
            elements: extra.elements,
            locators: { ...itemMap.locators, ...extra.locators },
            group: new ItemGroup(owner, key, root, itemMap.elements),
        };
    }
}
