import type { Locator } from '@playwright/test';
import { Element } from '../atoms/Element.ts';
import { ElementDescriptor } from '../atoms/ElementDescriptor.ts';
import { isLocator } from '../locator-options.ts';

/**
 * A function that finds or builds one part from its owner's `root`: it returns a locator, which
 * becomes an {@link Element}, or a component, which is kept as it is.
 *
 * @typeParam TResult - What the function returns.
 * @public
 */
export type TPartFactory<TResult extends object = object> = (root: Locator) => TResult;

/**
 * One thing on a page or in a component: a control, a piece of text or a whole component.
 *
 * @remarks
 * Any of these, in any mix:
 *
 * - a control by its name: `button('Save')`, `textInput('Email')`, `link('Help')`;
 * - your own element class: `defineElement(PriceTag, (root) => root.locator('.price'))`;
 * - anything Playwright can find: `(root) => root.getByTestId('total')`, which becomes an
 *   {@link Element};
 * - a component: `(root) => new Dialog(root.getByRole('dialog'), { closeButton: 'Close' })`.
 *
 * @public
 */
export type TPart = ElementDescriptor<Element> | TPartFactory;

/**
 * Named parts, such as `{ email: textInput('Email'), submit: button('Sign in') }`.
 *
 * @public
 */
export type TParts = Readonly<Record<string, TPart>>;

/**
 * What a part becomes: the class of a control, an {@link Element} for a locator, or the component
 * itself.
 *
 * @typeParam TDefinition - The part.
 * @public
 */
export type TPartOf<TDefinition> =
    TDefinition extends ElementDescriptor<infer TElement>
        ? TElement
        : TDefinition extends TPartFactory<infer TResult>
          ? TResult extends Locator
              ? Element
              : TResult
          : never;

/**
 * What named parts become, under the same names. A part that is optional stays optional.
 *
 * @typeParam TDefinitions - The named parts.
 * @public
 */
export type TPartInstances<TDefinitions> = {
    readonly [TName in keyof TDefinitions]: TPartOf<Exclude<TDefinitions[TName], undefined>>;
};

/**
 * `unknown` for one type and `never` for a union, so that intersecting with it rejects a union.
 *
 * @typeParam TValue - The type to check.
 * @typeParam TWhole - The whole of `TValue`, which detects unions; leave it as the default.
 * @public
 */
export type TNotUnion<TValue, TWhole = TValue> = TValue extends unknown
    ? [TWhole] extends [TValue]
        ? unknown
        : never
    : never;

/**
 * Names that become properties of a page or component, checked against the names it already uses.
 *
 * @remarks
 * A name in `TTaken` is typed as a message, so the compiler error explains itself. A union of
 * definitions is rejected, because it does not say which names exist.
 *
 * @typeParam TDefinitions - The named definitions.
 * @typeParam TTaken - The names that are already used.
 * @public
 */
export type TFreeNames<TDefinitions, TTaken> = {
    readonly [TName in keyof TDefinitions]: TName extends TTaken
        ? `"${TName & string}" is already used. Choose another name.`
        : TDefinitions[TName];
} & TNotUnion<TDefinitions>;

/**
 * Builds one part.
 *
 * @param root - The owner's root, which the part is looked up in.
 * @param part - The part to build.
 * @param name - The part's name, for the error message.
 * @returns The element or component.
 * @throws `TypeError` If `part` is not a part, such as a bare name. Types reject this, but
 * Playwright runs tests without checking types.
 * @internal
 */
function createPart(root: Locator, part: TPart, name: string): object {
    if (part instanceof ElementDescriptor) {
        return part.build(root);
    }
    if (typeof part !== 'function') {
        throw new TypeError(
            `"${name}" must say what it is, such as button('Save') or (root) => root.getByText('Saved').`,
        );
    }
    const built = part(root);
    return isLocator(built) ? new Element(built) : built;
}

/**
 * Builds named parts.
 *
 * @typeParam TDefinitions - The named parts.
 * @param root - The owner's root, which every part is looked up in.
 * @param parts - The parts to build.
 * @returns The elements and components, under the same names.
 * @internal
 */
export function createParts<TDefinitions extends TParts>(
    root: Locator,
    parts: TDefinitions,
): TPartInstances<TDefinitions> {
    const built = Object.entries(parts).map(([name, part]) => [name, createPart(root, part, name)]);
    // `Object.fromEntries` loses the key type; the keys are exactly the names in `parts`.
    return Object.fromEntries(built) as TPartInstances<TDefinitions>;
}

/**
 * Names that would break a page or component even when it does not use them: `then` would make
 * `await` treat it as a promise, and `api` is only present when an API is configured.
 */
const NEVER_FREE: readonly string[] = ['then', 'api'];

/**
 * Checks that names can become properties of a page or component.
 *
 * @remarks
 * Types reject a name that is already used, but Playwright runs tests without checking types.
 * Without this, a section called `goto` would silently replace the page's `goto()`.
 *
 * @param owner - The page or component that will have the properties.
 * @param names - The names to check.
 * @throws If a name is already used by the owner or one of its methods.
 * @internal
 */
export function assertFreeNames(owner: object, names: readonly string[]): void {
    const taken = names.find((name) => name in owner || NEVER_FREE.includes(name));
    if (taken !== undefined) {
        throw new Error(
            `${owner.constructor.name} cannot use the name "${taken}" here, because it is already used. Choose another name.`,
        );
    }
}
