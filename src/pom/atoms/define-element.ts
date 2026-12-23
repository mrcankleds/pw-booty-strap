import type { Element } from './Element.ts';
import { ElementDescriptor } from './ElementDescriptor.ts';
import type {
    IRoleElementClass,
    TAccessibleName,
    TAriaRole,
    TElementClass,
    TElementDefinition,
    TRoleDefinition,
} from './types.ts';

/**
 * Declares an element of a class you choose, found by its accessible name.
 *
 * @remarks
 * For the built-in controls, the short functions say the same in fewer words: `button('Save')` is
 * `defineElement(Button, 'Save')`. Use `defineElement` for an element class of your own.
 *
 * The class's static `ROLE` resolves the name, so `defineElement(Checkbox, 'Remember me')` is
 * `root.getByRole('checkbox', { name: 'Remember me', exact: true })` wrapped in a `Checkbox`.
 * Every built-in element class has a role. A string is the exact accessible name, and a regular
 * expression matches part of it. A raw locator or root-scoped resolver works too. A `TextInput`
 * name also finds a `searchbox` or `spinbutton`.
 *
 * The result works wherever parts are named: a section of `definePage`, `defineComponent`, and the
 * `elements` of ready-made components such as `Dialog` and `Card`.
 *
 * @example
 * ```ts
 * import { Button, button, defineElement, definePage } from 'pw-booty-strap/pom';
 *
 * class HoldButton extends Button {
 *     public async hold(): Promise<void> {
 *         await this.locator.click({ delay: 1000 });
 *     }
 * }
 *
 * export class AccountPage extends definePage({
 *     path: '/account',
 *     sections: {
 *         settings: {
 *             save: button('Save'),
 *             deleteAccount: defineElement(HoldButton, 'Hold to delete'),
 *         },
 *     },
 * }) {}
 *
 * const account = await web.open(AccountPage);
 * await account.settings.deleteAccount.hold(); // a HoldButton
 * ```
 *
 * @typeParam TElement - The element class to create.
 * @param type - An element class with a static `ROLE`, such as `TextInput` or `Checkbox`.
 * @param definition - The accessible name (an exact string or a regular expression), a raw
 * locator or a root-scoped resolver.
 * @returns A part to name on a page or component.
 * @public
 */
export function defineElement<TElement extends Element>(
    type: IRoleElementClass<TElement>,
    definition: TAccessibleName | TElementDefinition,
): ElementDescriptor<TElement>;
/**
 * Declares an element of a class you choose, found by a raw locator or resolver.
 *
 * @remarks
 * Use this form for an element class without a static `ROLE`, such as a project's own
 * {@link Element} subclass: `defineElement(PriceTag, (root) => root.locator('.price'))`.
 *
 * @typeParam TElement - The element class to create.
 * @param type - Any element class whose constructor takes a locator.
 * @param definition - A raw locator or a root-scoped resolver.
 * @returns A part to name on a page or component.
 */
export function defineElement<TElement extends Element>(
    type: TElementClass<TElement>,
    definition: TElementDefinition,
): ElementDescriptor<TElement>;
export function defineElement<TElement extends Element>(
    type: TElementClass<TElement> & {
        /** The class's ARIA role, when it has one. */
        readonly ROLE?: TAriaRole;
    },
    definition: TRoleDefinition,
): ElementDescriptor<TElement> {
    return new ElementDescriptor(type, definition, type.ROLE);
}
