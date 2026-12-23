import type { Locator } from '@playwright/test';
import type { Element } from './Element.ts';
import type { ElementDescriptor } from './ElementDescriptor.ts';

/**
 * A root-scoped locator resolver used when a raw locator alone is not enough.
 *
 * @public
 */
export type TElementResolver = (root: Locator) => Locator;

/**
 * A raw locator or a resolver scoped to the component root.
 *
 * @public
 */
export type TElementDefinition = Locator | TElementResolver;

/**
 * One structural part of a component, such as its header, title, body or message: a raw locator, or
 * a resolver that receives the component's root.
 *
 * @remarks
 * Every component accepts its parts this way.
 *
 * @example
 * ```ts
 * const card = new Card(page.getByTestId('product'), { title: (root) => root.locator('.name') });
 * ```
 *
 * @public
 */
export type TPartDefinition = TElementDefinition;

/**
 * A constructor for an {@link Element} class, such as `TextInput` or a project's own subclass.
 *
 * @typeParam TElement - The element the class creates.
 * @public
 */
export type TElementClass<TElement extends Element> = new (locator: Locator) => TElement;

/**
 * An {@link Element} class with a static ARIA `role`, so it can be found by accessible name.
 *
 * @typeParam TElement - The element the class creates.
 * @public
 */
export interface IRoleElementClass<TElement extends Element> extends TElementClass<TElement> {
    /** The role an accessible name is resolved with, such as `"checkbox"`. */
    readonly ROLE: TAriaRole;
}

/**
 * One entry of an `elements` map: a raw locator or resolver, which becomes a generic
 * {@link Element}, or an {@link ElementDescriptor} from `defineElement`, which becomes its own
 * class.
 *
 * @public
 */
export type TElementMapEntry = TElementDefinition | ElementDescriptor<Element>;

/**
 * A map from stable element names to raw locators, root-scoped resolvers or typed element
 * descriptors.
 *
 * @public
 */
export type TElementDefinitions = Readonly<Record<string, TElementMapEntry>>;

/**
 * The element an `elements` map entry becomes: a descriptor's own class, or `TElement` for a raw
 * locator or resolver.
 *
 * @typeParam TEntry - The map entry.
 * @typeParam TElement - The element created for a raw locator or resolver.
 * @public
 */
export type TElementOf<TEntry, TElement extends Element = Element> =
    TEntry extends ElementDescriptor<infer TDescribed> ? TDescribed : TElement;

/**
 * The arguments after `root` for creating an element map: the definitions are required only when
 * `TDefinitions` declares named elements, and optional for open or empty maps.
 *
 * @typeParam TDefinitions - The element names and their locator definitions.
 * @public
 */
export type TElementMapArgs<TDefinitions extends TElementDefinitions> =
    string extends keyof TDefinitions
        ? [definitions?: TDefinitions]
        : Partial<TDefinitions> extends TDefinitions
          ? [definitions?: TDefinitions]
          : [definitions: TDefinitions];

/**
 * An empty element map that preserves `never` as the available element-name union.
 *
 * @public
 */
export type TNoElementDefinitions = Readonly<Record<string, never>>;

/**
 * Raw locators generated from an element definition map.
 *
 * @remarks
 * The map is homomorphic over `TDefinitions`, so an optional definition gives an optional locator.
 * The `never`-typed index signature of {@link TNoElementDefinitions} is dropped, leaving no names.
 *
 * @typeParam TDefinitions - The element names and their definitions.
 * @public
 */
export type TElementLocators<TDefinitions extends TElementDefinitions> = {
    readonly [
        TName in keyof TDefinitions as [TDefinitions[TName]] extends [never] ? never : TName
    ]: Locator;
};

/**
 * Semantic elements generated from an element definition map: each descriptor's own class, and
 * `TElement` for every raw locator or resolver.
 *
 * @remarks
 * The map is homomorphic over `TDefinitions`, so an optional definition gives an optional element.
 * The `never`-typed index signature of {@link TNoElementDefinitions} is dropped, leaving no names.
 *
 * @typeParam TDefinitions - The element names and their definitions.
 * @typeParam TElement - The element created for a raw locator or resolver.
 * @public
 */
export type TElementInstances<
    TDefinitions extends TElementDefinitions,
    TElement extends Element = Element,
> = {
    readonly [
        TName in keyof TDefinitions as [TDefinitions[TName]] extends [never] ? never : TName
    ]: TElementOf<Exclude<TDefinitions[TName], undefined>, TElement>;
};

/**
 * The typed raw locators and semantic elements made from an element definition map.
 *
 * @public
 */
export interface IElementMap<
    TDefinitions extends TElementDefinitions,
    TElement extends Element = Element,
> {
    /** Semantic element wrappers, keyed by their stable configured names. */
    readonly elements: TElementInstances<TDefinitions, TElement>;
    /** Raw locators, keyed by their stable configured names. */
    readonly locators: TElementLocators<TDefinitions>;
}

/**
 * An ARIA role accepted by Playwright's `getByRole`, such as `"button"`, `"tab"` or `"menuitem"`.
 *
 * @public
 */
export type TAriaRole = Parameters<Locator['getByRole']>[0];

/**
 * An accessible name: a string matches the whole name exactly, and a regular expression matches any
 * part of it.
 *
 * @public
 */
export type TAccessibleName = string | RegExp;

/**
 * An element of a known ARIA role, given by its accessible name, a raw locator, or a root-scoped
 * resolver.
 *
 * @remarks
 * A string is the most concise form: it resolves to `root.getByRole(role, { name, exact: true })`,
 * which anchors the element to its role and accessible name rather than to markup or styling. A
 * regular expression suits a name that changes, such as `/^Basket \(\d+\)$/`.
 *
 * @public
 */
export type TRoleDefinition = TAccessibleName | TElementDefinition;

/**
 * A map from stable names to role-element definitions.
 *
 * @public
 */
export type TRoleDefinitions = Readonly<Record<string, TRoleDefinition>>;

/**
 * The configured names in a role-element definition map.
 *
 * @typeParam TDefinitions - The role-element definitions.
 * @public
 */
export type TRoleName<TDefinitions extends TRoleDefinitions> = Extract<
    TDefinitions extends TNoElementDefinitions ? never : keyof TDefinitions,
    string
>;

/**
 * Raw locator properties generated from a role-element definition map, keyed as
 * `<name><TSuffix>` (for example `profileTab`).
 *
 * @remarks
 * An optional definition gives an optional locator: the inner map remaps each key with `as`, which
 * keeps the modifiers of the key it came from, and drops the `never`-typed index signature of
 * {@link TNoElementDefinitions}. The outer map has no `as` clause of its own, so a component that
 * builds its locators with a widened `string` suffix can still assign them to this type.
 *
 * @typeParam TDefinitions - The role-element definitions.
 * @typeParam TSuffix - The suffix appended to every configured name.
 * @public
 */
export type TRoleLocators<TDefinitions extends TRoleDefinitions, TSuffix extends string> = {
    readonly [
        TName in keyof {
            readonly [
                TKey in keyof TDefinitions as [TDefinitions[TKey]] extends [never]
                    ? never
                    : `${TKey & string}${TSuffix}`
            ]: TDefinitions[TKey];
        }
    ]: Locator;
};

/**
 * Semantic elements generated from a role-element definition map.
 *
 * @remarks
 * An optional definition gives an optional element: like `Pick`, the map keeps each entry's
 * modifiers. It has no `as` clause, so a component can still index it with a generic
 * {@link TRoleName} and get `TElement`.
 *
 * @typeParam TDefinitions - The role-element definitions.
 * @typeParam TElement - The semantic element class created for every definition.
 * @public
 */
export type TRoleElements<TDefinitions extends TRoleDefinitions, TElement extends Element> = {
    readonly [TName in keyof Pick<TDefinitions, TRoleName<TDefinitions>>]: TElement;
};

/**
 * The typed raw locators and semantic elements made from a role-element definition map.
 *
 * @typeParam TDefinitions - The role-element definitions.
 * @typeParam TElement - The semantic element class created for every definition.
 * @typeParam TSuffix - The suffix appended to each name in `locators`.
 * @public
 */
export interface IRoleMap<
    TDefinitions extends TRoleDefinitions,
    TElement extends Element,
    TSuffix extends string,
> {
    /** Semantic elements, keyed by their stable configured names. */
    readonly elements: TRoleElements<TDefinitions, TElement>;
    /** Raw locators, keyed as `<name><TSuffix>`. */
    readonly locators: TRoleLocators<TDefinitions, TSuffix>;
}

/**
 * How {@link createRoleMap} resolves and wraps each definition.
 *
 * @typeParam TElement - The semantic element class created for every definition.
 * @typeParam TSuffix - The suffix appended to each name in the generated locators.
 * @public
 */
export interface IRoleMapOptions<TElement extends Element, TSuffix extends string> {
    /** The ARIA role that an accessible name (a string or regular expression) is resolved with. */
    readonly role: TAriaRole;
    /** The suffix appended to each configured name in the raw-locator map, such as `"Tab"`. */
    readonly suffix: TSuffix;
    /** Creates the semantic element wrapper for each resolved locator. */
    readonly create: (locator: Locator) => TElement;
    /**
     * Names the owning component keeps for itself, each mapped to what it is reserved for, such
     * as `{ list: 'the tab list' }`.
     */
    readonly reserved?: Readonly<Record<string, string>>;
}

/**
 * A button's accessible name (an exact string or a regular expression), raw locator, or root-scoped
 * locator resolver.
 *
 * @public
 */
export type TButtonDefinition = TRoleDefinition;
