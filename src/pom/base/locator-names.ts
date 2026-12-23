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
 * Lists the locator names of the structural parts that a configuration actually defines.
 *
 * @remarks
 * Structural parts (such as a dialog's `header`) expose a locator under the same name as the
 * configuration key, unless `rename` maps the key to a different locator name (a drawer's
 * `trigger` is exposed as `triggerButton`).
 *
 * @example
 * ```ts
 * partSources({ header: locator }, ['header', 'body']); // [['header', 'header']]
 * partSources({ trigger: 'Open' }, ['trigger'], { trigger: 'triggerButton' }); // [['triggerButton', 'trigger']]
 * ```
 *
 * @typeParam TKey - The configuration keys to inspect.
 * @param config - The component configuration.
 * @param keys - The structural keys to look for, in the order they are reported.
 * @param rename - Optional locator names for keys that are exposed under a different name.
 * @returns One `[locatorName, key]` pair per key that is defined in `config`.
 * @internal
 */
export function partSources<TKey extends string>(
    config: Readonly<Partial<Record<TKey, unknown>>>,
    keys: readonly TKey[],
    rename?: Readonly<Partial<Record<TKey, string>>>,
): TLocatorNameSource[] {
    return keys
        .filter((key) => config[key] !== undefined)
        .map((key): TLocatorNameSource => [rename?.[key] ?? key, key]);
}
