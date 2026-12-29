import type { Locator } from '@playwright/test';
import type {
    IElementMap,
    TElementDefinitions,
    TElementLocators,
    TNoElementDefinitions,
    TPartDefinition,
    TRoleDefinitions,
    TRoleLocators,
    TRoleName,
} from '../atoms/types.ts';
import type { TLocatorNameSource } from './locator-names.ts';

/**
 * Extracts the definition map stored under `TKey` in a component configuration, or the empty map
 * when the configuration does not declare one.
 *
 * @remarks
 * Only a map that is certainly present contributes names. An optional map with named entries
 * (`elements?: { accept: … }`) contributes none, because its entries may be absent at runtime;
 * construction boundaries reject that shape outright (see {@link TInferableConfig}). An optional
 * open map keeps only its index signature, which already reads as possibly absent, so named
 * entries mixed into it (`elements?: Record<string, …> & { accept: … }`) are not exposed as
 * definite; a pure index-signature map is unchanged. Present and empty maps are returned as they
 * are.
 *
 * @example
 * ```ts
 * type TTabs = TConfigDefinitions<{ tabs: { profile: string } }, 'tabs', TRoleDefinitions>;
 * // { profile: string }
 * ```
 *
 * @typeParam TConfig - The component configuration.
 * @typeParam TKey - The configuration property that holds the map.
 * @typeParam TConstraint - The broadest definition map accepted under `TKey`.
 * @public
 */
export type TConfigDefinitions<
    TConfig,
    TKey extends string,
    TConstraint extends Readonly<Record<string, unknown>>,
> =
    TConfig extends Partial<Readonly<Record<TKey, infer TDefinitions>>>
        ? TDefinitions extends TConstraint
            ? TConfig extends Readonly<Record<TKey, unknown>>
                ? TDefinitions
                : string extends keyof TDefinitions
                  ? {
                        // An optional open map keeps only its index signature.
                        [TName in keyof TDefinitions as string extends TName
                            ? TName
                            : never]: TDefinitions[TName];
                    }
                  : TNoElementDefinitions
            : TNoElementDefinitions
        : TNoElementDefinitions;

/**
 * The definition type that each map of a component configuration accepts, such as
 * `{ items: TRoleDefinition; elements: TElementMapEntry }`.
 *
 * @remarks
 * Read from the component's widest configuration: every property that is an open map of names
 * counts.
 *
 * @typeParam TBase - The component's widest configuration.
 * @public
 */
export type TDefinitionMaps<TBase> = {
    readonly [TKey in keyof TBase as string extends keyof Exclude<TBase[TKey], undefined>
        ? TKey
        : never]-?: Exclude<TBase[TKey], undefined> extends Readonly<
        Record<string, infer TDefinition>
    >
        ? Exclude<TDefinition, undefined>
        : never;
};

/**
 * A component configuration in which no map has names yet.
 *
 * @remarks
 * The default `TConfig` of a component whose options are all optional, so that `new Alert(root)`
 * has no named elements.
 *
 * @example
 * ```ts
 * class Alert<TConfig extends IAlertConfig = TUnnamedConfig<IAlertConfig>> {}
 * ```
 *
 * @typeParam TConfig - The component's configuration.
 * @public
 */
export type TUnnamedConfig<TConfig> = {
    readonly [TKey in keyof TConfig]: TKey extends keyof TDefinitionMaps<TConfig>
        ? TNoElementDefinitions
        : TConfig[TKey];
};

/**
 * The type given to an option that a configuration does not have, so that the compiler error names
 * the option.
 *
 * @typeParam TKey - The unknown option.
 * @public
 */
export type TUnknownOption<TKey> =
    `Unknown option "${TKey & string}". Check its spelling, or remove it.`;

/**
 * Re-states a component configuration so TypeScript can infer it one named entry at a time, and
 * checks each supplied entry against `TConfig`.
 *
 * @remarks
 * Inferring a whole configuration from an object literal fails as soon as a definition map holds
 * an unannotated resolver such as `(root) => root.locator('.body')`: TypeScript must settle the
 * configuration type before it can type `root`, so it falls back to the widest configuration.
 * Mapping over the configuration's own keys, and over each definition map's keys, lets TypeScript
 * infer the entry names first and type every resolver from `TMaps` afterwards.
 *
 * When `TConfig` is supplied explicitly, every entry must also match the type `TConfig` declares
 * for it (see {@link TInferableDefinitions}), so a raw locator cannot stand in for a declared
 * element descriptor.
 *
 * The boundary also rejects configurations whose names might be absent at runtime, so callers
 * narrow them first:
 *
 * - an optional definition map with named entries (`elements?: { accept: … }`); open maps such as
 *   `TElementDefinitions` may stay optional;
 * - a union of configurations, such as `typeof a | typeof b`
 *
 * Each rejected property is typed `never`, so the error names it. An option that `TBase` does not
 * have is typed as a message instead (see {@link TUnknownOption}).
 *
 * The union check for definition maps sits beside each map's inferred type, not around it:
 * TypeScript 7.1 stops typing resolvers when a condition wraps a map and the component is built
 * inside a callback passed to a generic function, such as `expect` or `test.step`.
 *
 * @typeParam TConfig - The component configuration being inferred.
 * @typeParam TBase - The widest configuration; keys it does not declare are rejected.
 * @typeParam TMaps - Each definition-map key mapped to the definition type its entries accept; read
 *   from `TBase` unless given.
 * @typeParam TWhole - The whole configuration, which detects unions; leave it as the default.
 * @typeParam TChecks - Properties that must also have a type of their own, such as an endpoint of
 *   the configured API. A value that does not is reported on its own property, with the types that
 *   would fit; an intersection would reject the whole configuration instead.
 * @public
 */
export type TInferableConfig<
    TConfig extends TBase,
    TBase,
    TMaps extends object = TDefinitionMaps<TBase>,
    TWhole extends TBase = TConfig,
    TChecks extends object = object,
> = {
    readonly [TKey in keyof TConfig]: TKey extends keyof TChecks
        ? TConfig[TKey] extends TChecks[TKey]
            ? TConfig[TKey]
            : TChecks[TKey]
        : TKey extends keyof TMaps
          ? (
                Pick<TConfig, TKey> extends Required<Pick<TConfig, TKey>>
                    ? true
                    : string extends keyof Exclude<TConfig[TKey], undefined>
                      ? true
                      : false
            ) extends true
              ? TInferableDefinitions<TConfig[TKey], TMaps[TKey]> &
                    ([TWhole] extends [TConfig] ? unknown : never)
              : never
          : TKey extends keyof TBase
            ? [TWhole] extends [TConfig]
                ? TConfig[TKey]
                : never
            : TUnknownOption<TKey>;
};

/**
 * The type of the `root` parameter when a component is created without a configuration, as in
 * `new Alert(root)`.
 *
 * @remarks
 * For a component whose options are all optional. Give the class's `TConfig` a default of
 * {@link TUnnamedConfig}, and add a constructor overload that takes only this parameter. The
 * component then has no configured names. When `TConfig`
 * declares names, or has a required option, `root` alone is rejected with this message.
 *
 * @example
 * ```ts
 * public constructor(root: TRootOnly<TConfig>);
 * public constructor(root: Locator, config: TInferableConfig<TConfig, IAlertConfig>);
 * ```
 *
 * @typeParam TConfig - The component configuration.
 * @public
 */
export type TRootOnly<TConfig> = object extends TConfig
    ? Locator
    : 'Pass the configuration as the second argument: its type has required options.';

/**
 * Re-states one definition map by its entry names so each entry is typed as `TDefinition` and as
 * the type `TDefinitions` declares for it.
 *
 * @remarks
 * While `TDefinitions` is being inferred, its entries take the type of the supplied values, so the
 * intersection only adds `TDefinition`, which types unannotated resolvers. When `TDefinitions` is
 * declared explicitly, the intersection requires each value to match its declared entry: a raw
 * `Locator` is rejected where an element descriptor is declared.
 *
 * The `never` entries of an empty map (such as a default `TNoElementDefinitions`, used while
 * nothing has been inferred yet) accept plain `TDefinition`, so resolvers stay contextually typed.
 *
 * @typeParam TDefinitions - The definition map whose entry names (and declared entries) are kept.
 * @typeParam TDefinition - The definition type every entry accepts.
 * @public
 */
export type TInferableDefinitions<TDefinitions, TDefinition> = {
    readonly [TName in keyof TDefinitions]: [TDefinitions[TName]] extends [never]
        ? TDefinition
        : TDefinitions[TName] & TDefinition;
};

/**
 * The optional `elements` map shared by every configurable component.
 *
 * @remarks
 * A configuration interface accepts any names. To name them in a type argument, such as a
 * subclass's, use the type of the configuration itself: `Dialog<typeof CONFIG>`.
 *
 * @public
 */
export interface IElementsConfig {
    /**
     * Additional named content or controls, as raw locators or root-scoped resolvers.
     * Also accepts descriptors from `defineElement`. Optional, with no default: when omitted, the
     * `elements` map is empty.
     */
    readonly elements?: TElementDefinitions;
}

/**
 * Extracts the configured generic element definitions from a component configuration.
 *
 * @typeParam TConfig - The component configuration.
 * @public
 */
export type TConfigElements<TConfig> = TConfigDefinitions<TConfig, 'elements', TElementDefinitions>;

/**
 * Extracts a component's role-keyed item map, such as an accordion's `items` or a tab list's `tabs`.
 *
 * @typeParam TConfig - The component configuration.
 * @typeParam TKey - The configuration property that holds the items.
 * @public
 */
export type TConfigItems<TConfig, TKey extends string = 'items'> = TConfigDefinitions<
    TConfig,
    TKey,
    TRoleDefinitions
>;

/**
 * The configured names of a component's item map.
 *
 * @typeParam TConfig - The component configuration.
 * @typeParam TKey - The configuration property that holds the items.
 * @public
 */
export type TConfigItemName<TConfig, TKey extends string = 'items'> = TRoleName<
    TConfigItems<TConfig, TKey>
>;

/**
 * The raw locators of an item component: each item as `<name><TSuffix>`, plus each element by name.
 *
 * @typeParam TItems - The configured item definitions.
 * @typeParam TSuffix - The suffix appended to each item name, such as `'Trigger'`.
 * @typeParam TElements - The configured element definitions.
 * @public
 */
export type TItemLocators<
    TItems extends TRoleDefinitions,
    TSuffix extends string,
    TElements extends TElementDefinitions,
> = TRoleLocators<TItems, TSuffix> & TElementLocators<TElements>;

/**
 * The elements built from a component's `elements` map, with their raw locators.
 *
 * @typeParam TElements - The configured element definitions.
 * @internal
 */
export interface IExtraElements<TElements extends TElementDefinitions>
    extends IElementMap<TElements> {
    /** Each exposed locator name paired with its configuration entry, for `assertUniqueLocatorNames`. */
    readonly sources: readonly TLocatorNameSource[];
}

/**
 * The structural parts shared by components that open, such as a dialog or a drawer.
 *
 * @public
 */
export interface IContentPartsConfig {
    /**
     * The header, as a raw locator or a `(root) => Locator` resolver. Optional, with no default:
     * when omitted, `locators.header` is absent.
     */
    readonly header?: TPartDefinition;
    /**
     * The body, as a raw locator or a `(root) => Locator` resolver. Optional, with no default: when
     * omitted, `locators.body` is absent.
     */
    readonly body?: TPartDefinition;
    /**
     * The footer, as a raw locator or a `(root) => Locator` resolver. Optional, with no default:
     * when omitted, `locators.footer` is absent.
     */
    readonly footer?: TPartDefinition;
}

/**
 * The raw locators of a component's optional parts; a part that is not configured is absent.
 *
 * @typeParam TKey - The parts, such as `'title' | 'message'`.
 * @public
 */
export type TPartLocators<TKey extends string> = Readonly<Partial<Record<TKey, Locator>>>;

/**
 * The locators and locator-name sources of a component's configured parts.
 *
 * @typeParam TKey - The parts.
 * @internal
 */
export interface IPartMap<TKey extends string> {
    /** The locator of each configured part, by its configuration key. */
    readonly locators: TPartLocators<TKey>;
    /** Each exposed locator name paired with its configuration entry, for `assertUniqueLocatorNames`. */
    readonly sources: readonly TLocatorNameSource[];
}
