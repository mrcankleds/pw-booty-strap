import type { Locator } from '@playwright/test';
import { BaseComponent } from './BaseComponent.ts';
import { assertFreeNames, createParts } from './parts.ts';
import type { TFreeNames, TPartInstances, TParts } from './parts.ts';

/**
 * The names every component already uses, which its parts cannot have.
 *
 * @public
 */
export type TComponentName =
    | keyof BaseComponent
    | 'api'
    | 'constructor'
    | 'requireLocator'
    | 'then';

/**
 * A component built by {@link defineComponent}: a {@link BaseComponent} with each configured part as
 * a property.
 *
 * @typeParam TDefinitions - The component's named parts.
 * @public
 */
export type TDefinedComponent<TDefinitions extends TParts> = BaseComponent &
    TPartInstances<TDefinitions>;

/**
 * The base class that {@link defineComponent} returns. Extend it to add the component's own
 * actions and checks.
 *
 * @typeParam TDefinitions - The component's named parts.
 * @public
 */
export type TDefinedComponentClass<TDefinitions extends TParts> = new (
    root: Locator,
) => TDefinedComponent<TDefinitions>;

/**
 * Creates a component class from the parts it contains. Each part becomes a property.
 *
 * @remarks
 * A part is a control such as `button('Save')`, anything Playwright can find, or another component;
 * see {@link TPart}. Every part is looked up inside the root passed to the constructor, so one class
 * serves every copy of the component on a page.
 *
 * Names and types are inferred, so an unknown name is a compile error. A part cannot have a name that
 * every component already uses, such as `root` or `expectVisible`. A hand-written
 * {@link BaseComponent} subclass is still there for anything that does not fit.
 *
 * @example
 * ```ts
 * import { button, defineComponent, definePage, textInput } from 'pw-booty-strap/pom';
 *
 * export class LoginForm extends defineComponent({
 *     email: textInput('Email'),
 *     password: textInput('Password'),
 *     submit: button('Sign in'),
 * }) {
 *     public async signIn(email: string, password: string): Promise<void> {
 *         await this.email.fill(email);
 *         await this.password.fill(password);
 *         await this.submit.click();
 *     }
 * }
 *
 * export class LoginPage extends definePage({
 *     path: '/login',
 *     sections: { form: (root) => new LoginForm(root.getByRole('form')) },
 * }) {}
 *
 * const login = await web.open(LoginPage);
 * await login.form.signIn('ada@example.com', 'demo-password');
 * ```
 *
 * @typeParam TDefinitions - The component's named parts, inferred from `parts`.
 * @param parts - The component's parts, by name.
 * @returns A component class to extend (or to use as it is).
 * @throws When the component is created, if a part has a name that the component already uses.
 * @public
 */
export function defineComponent<TDefinitions extends TParts>(
    parts: TFreeNames<TDefinitions, TComponentName>,
): TDefinedComponentClass<TDefinitions>;
export function defineComponent(parts: TParts): TDefinedComponentClass<TParts> {
    return class DefinedComponent extends BaseComponent {
        /**
         * Creates the component and builds its parts.
         *
         * @param root - The locator for the component's outermost element.
         */
        public constructor(root: Locator) {
            super(root);
            assertFreeNames(this, Object.keys(parts));
            Object.assign(this, createParts(root, parts));
        }
    } as TDefinedComponentClass<TParts>;
}
