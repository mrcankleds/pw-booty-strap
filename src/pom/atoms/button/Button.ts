import { Element } from '../Element.ts';
import type { TAriaRole } from '../types.ts';

/**
 * A semantic wrapper for an accessible button.
 *
 * @remarks
 * `Button` inherits the common actions and assertions from {@link Element}. Extend it when a
 * project has a button-specific action or assertion that should be shared by several components.
 *
 * @example
 * ```ts
 * import { Button } from 'pw-booty-strap/pom';
 *
 * const save = new Button(page.getByRole('button', { name: 'Save' }));
 * await save.expectEnabled();
 * await save.click();
 * ```
 *
 * @public
 */
export class Button extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'button';
}
