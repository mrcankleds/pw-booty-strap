import { errors, type Locator } from '@playwright/test';
import { Element } from './Element.ts';
import { ElementDescriptor } from './ElementDescriptor.ts';
import { resolveDefinition, resolveRoleDefinition } from './resolve-definition.ts';
import type {
    IElementMap,
    IRoleMap,
    IRoleMapOptions,
    TAriaRole,
    TElementDefinitions,
    TElementMapArgs,
    TNoElementDefinitions,
    TRoleDefinition,
    TRoleDefinitions,
    TRoleElements,
    TRoleLocators,
} from './types.ts';

export {
    isAccessibleName,
    resolveDefinition,
    resolveRoleDefinition,
} from './resolve-definition.ts';

/**
 * Creates a typed collection of named elements from raw locators or root-scoped resolver functions.
 *
 * @example
 * ```ts
 * import { createElementMap } from 'pw-booty-strap/pom';
 *
 * const { elements, locators } = createElementMap(page.getByRole('article'), {
 *     title: (root) => root.getByRole('heading'),
 *     price: page.getByTestId('price'),
 * });
 * await elements.title.expectText('Blue kettle');
 * await locators.price.hover();
 * ```
 *
 * @typeParam TDefinitions - The stable element names and their locator definitions.
 * @param root - The component root that resolver functions receive.
 * @param args - The named element definitions; required when `TDefinitions` declares names.
 * @returns Typed semantic elements and their matching raw locators.
 * @public
 */
export function createElementMap<TDefinitions extends TElementDefinitions>(
    root: Locator,
    ...args: TElementMapArgs<TDefinitions>
): IElementMap<TDefinitions>;
/**
 * Creates a typed collection of named elements with a custom semantic element factory.
 *
 * @typeParam TDefinitions - The stable element names and their locator definitions.
 * @typeParam TElement - The semantic element type created for every definition.
 * @param root - The component root that resolver functions receive.
 * @param definitions - Named element definitions.
 * @param create - Creates the semantic element wrapper for each locator.
 * @returns Typed semantic elements and their matching raw locators.
 */
export function createElementMap<
    TDefinitions extends TElementDefinitions,
    TElement extends Element,
>(
    root: Locator,
    definitions: TDefinitions,
    create: (locator: Locator) => TElement,
): IElementMap<TDefinitions, TElement>;
/**
 * Creates a custom-factory element collection from definitions that might be absent.
 *
 * @remarks
 * The definitions are not inferred, so a possibly `undefined` map never yields names that look
 * defined: without an explicit `TDefinitions` the result has no names, and only `undefined` is
 * accepted. Give `TDefinitions` explicitly when its entries are optional; `undefined` is rejected
 * when it declares a required name.
 *
 * @typeParam TDefinitions - The stable element names; none unless given explicitly.
 * @typeParam TElement - The semantic element type created for every definition.
 * @param root - The component root that resolver functions receive.
 * @param definitions - Optional named element definitions.
 * @param create - Creates the semantic element wrapper for each locator.
 * @returns Typed semantic elements and their matching raw locators.
 */
export function createElementMap<
    TDefinitions extends TElementDefinitions | TNoElementDefinitions = TNoElementDefinitions,
    TElement extends Element = Element,
>(
    root: Locator,
    definitions:
        | NoInfer<TDefinitions>
        // Absent only when no name is required: an open, empty or all-optional map.
        | (string extends keyof TDefinitions
              ? undefined
              : Partial<TDefinitions> extends TDefinitions
                ? undefined
                : never),
    create: (locator: Locator) => TElement,
): IElementMap<TDefinitions, TElement>;
export function createElementMap(
    root: Locator,
    definitions: TElementDefinitions = {},
    create: (locator: Locator) => Element = (locator) => new Element(locator),
): IElementMap<TElementDefinitions> {
    const elements: Record<string, Element> = {};
    const locators: Record<string, Locator> = {};

    for (const [name, definition] of Object.entries(definitions)) {
        const element =
            definition instanceof ElementDescriptor
                ? definition.build(root)
                : create(resolveDefinition(root, definition));
        elements[name] = element;
        locators[name] = element.locator;
    }

    return {
        elements,
        locators,
    };
}

/**
 * Creates typed, root-scoped elements of one ARIA role from accessible names, raw locators or
 * resolvers.
 *
 * @remarks
 * This is the shared building block behind component maps such as a tab list's tabs or a menu's
 * items. A string definition resolves to `root.getByRole(role, { name, exact: true })`, and a
 * regular expression to `root.getByRole(role, { name })`.
 * Raw locators are used as given, so a control outside the root is still possible.
 *
 * @example
 * ```ts
 * const tabs = createRoleMap(page.getByRole('tablist'), { profile: 'Profile' }, {
 *     role: 'tab',
 *     suffix: 'Tab',
 *     create: (locator) => new Element(locator),
 * });
 * await tabs.elements.profile.click();
 * await expect(tabs.locators.profileTab).toHaveAttribute('aria-selected', 'true');
 * ```
 *
 * @typeParam TDefinitions - The stable names and their role-element definitions.
 * @typeParam TElement - The semantic element class created for every definition.
 * @typeParam TSuffix - The suffix appended to each name in the generated locators.
 * @param root - The element that contains the configured elements and that resolvers receive.
 * @param definitions - Stable names mapped to accessible names, raw locators or resolvers.
 * @param options - The role, locator-key suffix, element factory and reserved names.
 * @returns Typed semantic elements and their matching raw locators.
 * @throws If a configured name is one of `options.reserved`.
 * @public
 */
export function createRoleMap<
    TDefinitions extends TRoleDefinitions,
    TElement extends Element,
    TSuffix extends string,
>(
    root: Locator,
    definitions: TDefinitions,
    options: IRoleMapOptions<TElement, TSuffix>,
): IRoleMap<TDefinitions, TElement, TSuffix>;
/**
 * Creates a role-element map from definitions that might be absent.
 *
 * @remarks
 * The definitions are not inferred, so a possibly `undefined` map never yields names that look
 * defined: without an explicit `TDefinitions` the result has no names, and only `undefined` is
 * accepted. Give `TDefinitions` explicitly when its entries are optional; `undefined` is rejected
 * when it declares a required name.
 *
 * @typeParam TDefinitions - The stable names; none unless given explicitly.
 * @typeParam TElement - The semantic element class created for every definition.
 * @typeParam TSuffix - The suffix appended to each name in the generated locators.
 * @param root - The element that contains the configured elements and that resolvers receive.
 * @param definitions - Stable names mapped to role-element definitions, or `undefined`.
 * @param options - The role, locator-key suffix, element factory and reserved names.
 * @returns Typed semantic elements and their matching raw locators.
 * @throws If a configured name is one of `options.reserved`.
 */
export function createRoleMap<
    TDefinitions extends TRoleDefinitions | TNoElementDefinitions = TNoElementDefinitions,
    TElement extends Element = Element,
    TSuffix extends string = string,
>(
    root: Locator,
    definitions:
        | NoInfer<TDefinitions>
        // Absent only when no name is required: an open, empty or all-optional map.
        | (string extends keyof TDefinitions
              ? undefined
              : Partial<TDefinitions> extends TDefinitions
                ? undefined
                : never),
    options: IRoleMapOptions<TElement, TSuffix>,
): IRoleMap<TDefinitions, TElement, TSuffix>;
export function createRoleMap<
    TDefinitions extends TRoleDefinitions,
    TElement extends Element,
    TSuffix extends string,
>(
    root: Locator,
    definitions: TDefinitions | undefined,
    options: IRoleMapOptions<TElement, TSuffix>,
): IRoleMap<TDefinitions, TElement, TSuffix> {
    const elements: Record<string, TElement> = {};
    const locators: Record<string, Locator> = {};

    for (const [name, definition] of Object.entries(definitions ?? {})) {
        const reservedFor = options.reserved?.[name];
        if (reservedFor !== undefined) {
            throw new Error(`"${name}" is reserved for ${reservedFor}. Choose another name.`);
        }
        const element = createRoleElement(root, options.role, definition, options.create);
        elements[name] = element;
        locators[`${name}${options.suffix}`] = element.locator;
    }

    return {
        // The loop above writes exactly one entry per configured name, with the suffixed key.
        elements: elements as TRoleElements<TDefinitions, TElement>,
        locators: locators as TRoleLocators<TDefinitions, TSuffix>,
    };
}

/**
 * Creates one semantic element of a known ARIA role.
 *
 * @typeParam TElement - The semantic element class to create.
 * @param root - The component root that resolvers and accessible-name lookups are scoped to.
 * @param role - The ARIA role a string definition is resolved with.
 * @param definition - The accessible name, raw locator or root-scoped resolver.
 * @param create - Creates the semantic element wrapper for the resolved locator.
 * @returns The semantic element wrapper.
 * @internal
 */
export function createRoleElement<TElement extends Element>(
    root: Locator,
    role: TAriaRole,
    definition: TRoleDefinition,
    create: (locator: Locator) => TElement,
): TElement {
    return create(resolveRoleDefinition(root, role, definition));
}

/**
 * The attribute that says whether what a control shows or hides is open.
 *
 * @internal
 */
export const EXPANDED_ATTRIBUTE = 'aria-expanded';

/**
 * The attribute that holds the current value of a range widget, such as a slider or progress bar.
 *
 * @internal
 */
export const ARIA_VALUE_NOW = 'aria-valuenow';

/**
 * The attribute that holds the lowest value of a range widget.
 *
 * @internal
 */
export const ARIA_VALUE_MIN = 'aria-valuemin';

/**
 * The attribute that holds the highest value of a range widget.
 *
 * @internal
 */
export const ARIA_VALUE_MAX = 'aria-valuemax';

/**
 * The attribute that holds the human-readable value of a range widget.
 *
 * @internal
 */
export const ARIA_VALUE_TEXT = 'aria-valuetext';

/**
 * The lowest value of a range widget, when `aria-valuemin` is absent (WAI-ARIA authoring
 * practices).
 *
 * @internal
 */
export const DEFAULT_RANGE_MIN = 0;

/**
 * The highest value of a range widget, when `aria-valuemax` is absent (WAI-ARIA authoring
 * practices).
 *
 * @internal
 */
export const DEFAULT_RANGE_MAX = 100;

/**
 * Parses a numeric attribute such as `aria-valuenow`.
 *
 * @typeParam TFallback - The type of the fallback, for example `number` or `undefined`.
 * @param raw - The attribute value, or `null` when absent.
 * @param fallback - The value used when the attribute is absent, blank or not a number.
 * @returns The parsed number, or `fallback`.
 * @public
 */
export function parseNumberAttribute<TFallback extends number | undefined>(
    raw: string | null,
    fallback: TFallback,
): number | TFallback {
    if (raw === null || raw.trim() === '') {
        return fallback;
    }
    const parsed = Number(raw);
    return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * How long to wait for an optional inner control, such as a link inside a step, before acting on
 * its container, in milliseconds. Without a control that is the cost; a late one is still found.
 *
 * @internal
 */
export const INNER_CONTROL_GRACE_MS = 250;

/**
 * Waits briefly for an element that may legitimately be absent.
 *
 * @param locator - The element.
 * @param timeout - How long to wait, in milliseconds.
 * @returns `true` once it is attached, or `false` if it is still absent at the timeout.
 * @throws Any error other than the timeout.
 *
 * @internal
 */
export async function appearsWithin(locator: Locator, timeout: number): Promise<boolean> {
    try {
        await locator.waitFor({ state: 'attached', timeout });
        return true;
    } catch (error: unknown) {
        if (error instanceof errors.TimeoutError) {
            return false;
        }
        throw error;
    }
}
