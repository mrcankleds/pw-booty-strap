import type { Locator } from '@playwright/test';
import { Element } from '../atoms/Element.ts';
import type { TPartDefinition, TRoleDefinition } from '../atoms/types.ts';
import { createElementMap, resolveDefinition, resolveRoleDefinition } from '../atoms/util.ts';
import type { IElementsConfig, IExtraElements, IPartMap, TConfigElements } from './types.ts';
import { namedSources, partSources } from './locator-names.ts';

/**
 * Builds the `elements` map of a component configuration, which every configurable component
 * accepts.
 *
 * @remarks
 * Spread `sources` into `assertUniqueLocatorNames` with the component's own parts, and `locators`
 * into the locators passed to the base class.
 *
 * @example
 * ```ts
 * const extra = createExtraElements<TConfig>(root, config);
 * assertUniqueLocatorNames('Dialog', [['closeButton', 'closeButton'], ...extra.sources]);
 * super(root, { closeButton, ...extra.locators });
 * this.elements = extra.elements;
 * ```
 *
 * @typeParam TConfig - The component's inferred configuration; its `elements` type the result.
 * @param root - The component root that names and resolvers are scoped to.
 * @param config - The runtime configuration holding the optional `elements` map.
 * @returns The elements, their locators and their locator-name sources.
 * @internal
 */
export function createExtraElements<TConfig>(
    root: Locator,
    config: IElementsConfig,
): IExtraElements<TConfigElements<TConfig>> {
    // `TConfig` is inferred from this same runtime configuration, so its map matches these values.
    const { elements, locators } = createElementMap<TConfigElements<TConfig>>(
        root,
        (config.elements ?? {}) as TConfigElements<TConfig>,
        (locator) => new Element(locator),
    );
    return { elements, locators, sources: namedSources('elements', config.elements) };
}

/**
 * Resolves the optional structural parts of a component, such as its header, title or message.
 *
 * @remarks
 * Each configured part is exposed in `locators` under its configuration key; a part that is not
 * configured is absent. Spread `sources` into `assertUniqueLocatorNames`. A part with a default
 * locator is resolved with `resolveDefinition(root, config.title, fallback)` instead.
 *
 * @example
 * ```ts
 * const parts = createPartMap(root, config, ['title', 'message']);
 * assertUniqueLocatorNames('Alert', [...parts.sources, ...extra.sources]);
 * super(root, { ...parts.locators, ...extra.locators });
 * ```
 *
 * @typeParam TKey - The configuration keys of the parts.
 * @param root - The component root, which resolvers receive.
 * @param config - The runtime configuration holding the parts.
 * @param keys - The keys to resolve.
 * @returns The configured parts' locators and their locator-name sources.
 * @internal
 */
export function createPartMap<TKey extends string>(
    root: Locator,
    config: Readonly<Partial<Record<TKey, TPartDefinition>>>,
    keys: readonly TKey[],
): IPartMap<TKey> {
    const locators: Partial<Record<TKey, Locator>> = {};
    for (const key of keys) {
        const definition: TPartDefinition | undefined = config[key];
        if (definition !== undefined) {
            locators[key] = resolveDefinition(root, definition);
        }
    }
    return { locators, sources: partSources(config, keys) };
}

/**
 * Resolves a popup that may be portalled outside the component, such as a select's listbox or a
 * date picker's dialog: an accessible name becomes a page-wide lookup of the role, a locator is
 * used as given, a resolver receives the root and the default is any page-wide element with the
 * role.
 *
 * @param root - The component root (for example the select or date picker wrapper).
 * @param role - The popup's ARIA role.
 * @param definition - The accessible name, raw locator or resolver, if configured.
 * @returns The resolved popup locator.
 * @internal
 */
export function resolvePopup(
    root: Locator,
    role: 'dialog' | 'listbox',
    definition: TRoleDefinition | undefined,
): Locator {
    return resolveRoleDefinition(root, role, definition, root.page());
}

/**
 * Resolves the control of a combobox, such as a combobox's input or a custom select's trigger: an
 * accessible name becomes a `combobox` lookup inside the root, a locator is used as given, a
 * resolver receives the root and the default is the element with the role inside the root, or the
 * root itself when it has the role.
 *
 * @param root - The component root (the combobox or custom select wrapper, or the control itself).
 * @param definition - The accessible name, raw locator or resolver, if configured.
 * @returns The resolved control locator.
 * @internal
 */
export function resolveComboboxControl(
    root: Locator,
    definition: TRoleDefinition | undefined,
): Locator {
    return definition === undefined
        ? root.getByRole('combobox').or(root.locator('xpath=self::*[@role="combobox"]'))
        : resolveRoleDefinition(root, 'combobox', definition);
}

/**
 * Resolves a button that normally lives outside the component (a drawer or popover trigger, a
 * tooltip's anchor): an accessible name becomes a page-wide button lookup, a locator is used
 * as given and a resolver receives the root.
 *
 * @param root - The component root, passed to resolvers.
 * @param definition - The accessible name, raw locator or resolver.
 * @returns The resolved locator.
 * @internal
 */
export function resolvePageWideButton(root: Locator, definition: TRoleDefinition): Locator {
    return resolveRoleDefinition(root, 'button', definition, root.page());
}

/**
 * Copies an object without the properties whose value is `undefined`.
 *
 * @remarks
 * Under `exactOptionalPropertyTypes` an optional property may be absent but not `undefined`, so
 * optional parts are spread through this helper rather than assigned directly.
 *
 * @example
 * ```ts
 * const locators = { closeButton, ...definedOnly({ header: config.header, body: config.body }) };
 * ```
 *
 * @typeParam TEntries - The object of possibly `undefined` values; its keys are preserved.
 * @param entries - Property names mapped to values that may be `undefined`.
 * @returns A new object holding only the defined entries, typed with the same keys as optional.
 * @public
 */
export function definedOnly<TEntries extends object>(
    entries: TEntries,
): { [TKey in keyof TEntries]?: NonNullable<TEntries[TKey]> } {
    const result: { [TKey in keyof TEntries]?: NonNullable<TEntries[TKey]> } = {};
    for (const key in entries) {
        const value = entries[key];
        if (value !== undefined && value !== null) {
            result[key] = value;
        }
    }
    return result;
}

/**
 * Matches an element marked as the current item: `aria-current` present and not `"false"`.
 *
 * @internal
 */
export const ANY_CURRENT_SELECTOR = '[aria-current]:not([aria-current="false"])';

/**
 * Finds an element anywhere on the page by an id read from the DOM, which may contain characters
 * that mean something in CSS.
 *
 * @param scope - Any locator on the page.
 * @param id - The exact id.
 * @returns A locator for the element with that id.
 *
 * @internal
 */
export function byId(scope: Locator, id: string): Locator {
    return scope.page().locator(`[id=${quoteCssValue(id)}]`);
}

/**
 * Quotes text read from the DOM for use as a CSS attribute value.
 *
 * @param value - The raw value.
 * @returns The value in double quotes, with backslashes and quotes escaped.
 *
 * @internal
 */
export function quoteCssValue(value: string): string {
    return `"${value.replace(/["\\]/gu, '\\$&')}"`;
}

/**
 * Reads a state for every configured name at once and keeps the names for which it holds.
 *
 * @param names - The configured names.
 * @param holds - Reads the state for one name.
 * @returns The matching names, in configuration order.
 *
 * @internal
 */
export async function namesWhere<TName>(
    names: readonly TName[],
    holds: (name: TName) => Promise<boolean>,
): Promise<TName[]> {
    const states = await Promise.all(names.map(holds));
    return names.filter((_name, index) => states[index] === true);
}

/**
 * Checks that names are configured, and explains the first that is not.
 *
 * @remarks
 * Types reject an unknown name, but Playwright runs tests without checking types. Without this, a
 * misspelt name fails as `Cannot read properties of undefined`, or is ignored in silence.
 *
 * @param component - The component's class name, for the message.
 * @param items - The configured items, keyed by name.
 * @param names - The names to check.
 * @throws `Error` If a name is not configured. The message lists the configured names.
 *
 * @internal
 */
export function assertConfigured(
    component: string,
    items: object,
    names: readonly PropertyKey[],
): void {
    const unknown = names.find((name) => !Object.hasOwn(items, name));
    if (unknown === undefined) {
        return;
    }
    const configured = Object.keys(items).map((name) => JSON.stringify(name));
    throw new Error(
        `${component} has no item ${JSON.stringify(String(unknown))}. Configured: ${configured.join(', ') || '(none)'}.`,
    );
}

/**
 * Looks up one configured item, and explains a name that is not configured.
 *
 * @typeParam TItems - The items, keyed by configured name.
 * @typeParam TName - The name to look up.
 * @param component - The component's class name, for the message.
 * @param items - The configured items.
 * @param name - The name to look up.
 * @returns The item with that name.
 * @throws `Error` If no item has that name. The message lists the configured names.
 *
 * @internal
 */
export function itemNamed<TItems extends object, TName extends keyof TItems>(
    component: string,
    items: TItems,
    name: TName,
): TItems[TName] {
    assertConfigured(component, items, [name]);
    return items[name];
}

/**
 * Finds the first matching element for which a check holds, reading them all at once.
 *
 * @param items - A locator that matches the elements in order.
 * @param holds - The check, given one element.
 * @returns Its 0-based position, or `undefined` when the check holds for none.
 *
 * @internal
 */
export async function positionWhere(
    items: Locator,
    holds: (item: Locator) => Promise<boolean>,
): Promise<number | undefined> {
    const count = await items.count();
    const states = await Promise.all(
        Array.from({ length: count }, async (_unused, index) => await holds(items.nth(index))),
    );
    const index = states.indexOf(true);
    return index === -1 ? undefined : index;
}
