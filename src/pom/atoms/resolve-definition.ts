// Finds an element from what its owner says about it. A module of its own, because both
// `ElementDescriptor` and the element maps in `util.ts`, which use that class, need it.

import type { Locator, Page } from '@playwright/test';
import type { TAccessibleName, TAriaRole, TElementDefinition, TRoleDefinition } from './types.ts';

/**
 * Reports whether a definition is an accessible name rather than a locator or resolver.
 *
 * @param definition - The definition to check.
 * @returns `true` for a string or regular expression.
 *
 * @internal
 */
export function isAccessibleName(
    definition: TRoleDefinition | undefined,
): definition is TAccessibleName {
    return typeof definition === 'string' || definition instanceof RegExp;
}

/**
 * Finds an element of a known ARIA role from its definition.
 *
 * @remarks
 * This is the only place that turns an accessible name into a locator. A string matches the whole
 * name and a regular expression any part of it. For `'textbox'`, a name also finds a `searchbox` or
 * a `spinbutton`, which are the roles of `type="search"` and `type="number"` inputs.
 *
 * @example
 * ```ts
 * // A trigger that lives outside the component's root:
 * const trigger = resolveRoleDefinition(root, 'button', config.trigger, root.page());
 * ```
 *
 * @param root - The component root, which resolvers receive.
 * @param role - The ARIA role a name is looked up with.
 * @param definition - The accessible name, raw locator or resolver. When `undefined`, any element
 * with the role matches.
 * @param scope - Where names are looked up; the root unless given. Pass `root.page()` for an element
 * that may be outside the root.
 * @returns The resolved locator.
 *
 * @internal
 */
export function resolveRoleDefinition(
    root: Locator,
    role: TAriaRole,
    definition: TRoleDefinition | undefined,
    scope: Locator | Page = root,
): Locator {
    if (!isAccessibleName(definition)) {
        return resolveDefinition(root, definition, scope.getByRole(role));
    }
    const options = { name: definition, exact: true };
    const found = scope.getByRole(role, options);
    return role === 'textbox'
        ? found.or(scope.getByRole('searchbox', options)).or(scope.getByRole('spinbutton', options))
        : found;
}

/**
 * Resolves one raw locator or root-scoped element resolver.
 *
 * @example
 * ```ts
 * const save = resolveDefinition(dialog, (root) => root.getByTestId('save'));
 * const tabList = resolveDefinition(root, config.tabList, root.getByRole('tablist'));
 * ```
 *
 * @param root - The component root supplied to resolver functions.
 * @param definition - The raw locator or resolver to evaluate.
 * @returns The resolved Playwright locator.
 * @public
 */
export function resolveDefinition(root: Locator, definition: TElementDefinition): Locator;
/**
 * Resolves an optional raw locator or resolver, falling back when it is not configured.
 *
 * @param root - The component root supplied to resolver functions.
 * @param definition - The raw locator or resolver, if configured.
 * @param fallback - The locator returned when `definition` is `undefined`.
 * @returns The resolved locator, or `fallback`.
 */
export function resolveDefinition(
    root: Locator,
    definition: TElementDefinition | undefined,
    fallback: Locator,
): Locator;
/**
 * Resolves an optional raw locator or resolver.
 *
 * @param root - The component root supplied to resolver functions.
 * @param definition - The raw locator or resolver, if configured.
 * @returns The resolved locator, or `undefined` when not configured.
 */
export function resolveDefinition(
    root: Locator,
    definition: TElementDefinition | undefined,
): Locator | undefined;
export function resolveDefinition(
    root: Locator,
    definition: TElementDefinition | undefined,
    fallback?: Locator,
): Locator | undefined {
    if (definition === undefined) {
        return fallback;
    }
    return typeof definition === 'function' ? definition(root) : definition;
}
