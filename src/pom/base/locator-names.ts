import type { Locator } from '@playwright/test';
import { definedOnly } from '../../lib/values/index.ts';

/**
 * One name that a component will expose in its `locators`, and the configuration entry it came
 * from (for example `['closeButton', 'elements.closeButton']`).
 *
 * @internal
 */
export type TLocatorNameSource = readonly [name: string, source: string];

/**
 * Throws when two configuration entries would expose the same name in a component's `locators`.
 *
 * @remarks
 * Configured components merge several maps (items, elements, structural parts) into one
 * `locators` object. Without this check a later entry would silently replace an earlier one.
 *
 * @example
 * ```ts
 * assertUniqueLocatorNames('Dialog', [
 *     ['closeButton', 'closeButton'],
 *     ['closeButton', 'elements.closeButton'],
 * ]);
 * // Error: Dialog locator "closeButton" is defined more than once (closeButton, elements.closeButton). Rename one entry.
 * ```
 *
 * @param component - The component name used in the error message, such as `"Dialog"`.
 * @param entries - Every exposed locator name paired with the configuration entry it came from.
 * @throws If any name appears more than once.
 * @internal
 */
export function assertUniqueLocatorNames(
    component: string,
    entries: Iterable<TLocatorNameSource>,
): void {
    const sources = new Map<string, string[]>();
    for (const [name, source] of entries) {
        sources.set(name, [...(sources.get(name) ?? []), source]);
    }

    for (const [name, names] of sources) {
        if (names.length > 1) {
            throw new Error(
                `${component} locator "${name}" is defined more than once (${names.join(', ')}). Rename one entry.`,
            );
        }
    }
}

/**
 * Lists the locator names generated from a configured map, paired with their configuration path.
 *
 * @example
 * ```ts
 * namedSources('tabs', { profile: 'Profile' }, 'Tab'); // [['profileTab', 'tabs.profile']]
 * ```
 *
 * @param key - The configuration property that holds the map, such as `"tabs"`.
 * @param definitions - The configured map, if any.
 * @param suffix - The suffix the component appends to each name in `locators`.
 * @returns One `[locatorName, source]` pair per configured name.
 * @internal
 */
export function namedSources(
    key: string,
    definitions: Readonly<Record<string, unknown>> | undefined,
    suffix = '',
): TLocatorNameSource[] {
    return Object.keys(definitions ?? {}).map((name) => [`${name}${suffix}`, `${key}.${name}`]);
}

/**
 * Some of a component's locators, with the configuration entry that each name came from.
 *
 * @typeParam TLocators - The locators, by name.
 * @internal
 */
export interface ILocatorMap<TLocators extends object> {
    /** The locators, by the name they are exposed under. */
    readonly locators: TLocators;
    /** Each name paired with its configuration entry, for the message about a name used twice. */
    readonly sources: readonly TLocatorNameSource[];
}

/**
 * The locators that are there: one that may be `undefined` becomes optional.
 *
 * @typeParam TLocators - The locators, by name.
 * @internal
 */
export type TPresentLocators<TLocators> = {
    readonly [TName in keyof TLocators as undefined extends TLocators[TName]
        ? never
        : TName]: TLocators[TName];
} & {
    readonly [TName in keyof TLocators as undefined extends TLocators[TName]
        ? TName
        : never]?: Exclude<TLocators[TName], undefined>;
};

/**
 * Lists the locators that a component has of its own, such as its close button.
 *
 * @example
 * ```ts
 * ownLocators({ triggerButton: trigger.locator, closeButton: close?.locator }, { triggerButton: 'trigger' });
 * ```
 *
 * @typeParam TLocators - The locators, by name.
 * @param locators - The locators. One that is `undefined` is left out.
 * @param keys - The configuration key of each locator that has another name than its key.
 * @returns The locators that are there, and where their names came from.
 * @internal
 */
export function ownLocators<TLocators extends Readonly<Record<string, Locator | undefined>>>(
    locators: TLocators,
    keys?: Readonly<Partial<Record<keyof TLocators, string>>>,
): ILocatorMap<TPresentLocators<TLocators>> {
    const present = definedOnly(locators);
    return {
        // `definedOnly` makes every key optional; only those that may be `undefined` can be missing.
        locators: present as TPresentLocators<TLocators>,
        sources: Object.keys(present).map((name) => [name, keys?.[name] ?? name]),
    };
}

/**
 * Joins everything that a component exposes in its `locators`, and checks that no name is used
 * twice.
 *
 * @example
 * ```ts
 * const extra = createExtraElements<TConfig>(root, config);
 * super(root, joinLocators('Dialog', ownLocators({ closeButton: closeButton.locator }), extra));
 * this.elements = extra.elements;
 * ```
 *
 * @typeParam TFirst - The first locators.
 * @typeParam TSecond - The second locators.
 * @typeParam TThird - The third locators, if any.
 * @param component - The component's class name, for the message.
 * @param first - The first locators. The order decides the order of names in the message.
 * @param second - The second locators.
 * @param third - The third locators, if any.
 * @returns All the locators, for the constructor of the base class.
 * @throws If a name is used twice.
 * @internal
 */
export function joinLocators<
    TFirst extends object,
    TSecond extends object,
    TThird extends object = object,
>(
    component: string,
    first: ILocatorMap<TFirst>,
    second: ILocatorMap<TSecond>,
    third?: ILocatorMap<TThird>,
): TFirst & TSecond & TThird {
    assertUniqueLocatorNames(component, [
        ...first.sources,
        ...second.sources,
        ...(third?.sources ?? []),
    ]);
    // Without a third map, `TThird` is `object`, which asks for no names.
    return { ...first.locators, ...second.locators, ...third?.locators } as TFirst &
        TSecond &
        TThird;
}
