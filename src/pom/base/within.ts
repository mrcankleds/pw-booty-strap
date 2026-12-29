import type { Locator } from '@playwright/test';
import { isUnknownArray } from '../../lib/values/index.ts';
import {
    defineComponent,
    type TComponentName,
    type TDefinedComponent,
} from './define-component.ts';
import type { TFreeNames, TPartFactory, TParts } from './parts.ts';

/** Records which properties of a scoped section are parts. @internal */
export const WITHIN_PARTS = Symbol.for('pw-booty-strap.within-parts');

/**
 * Groups named parts of a page under one container locator. The section itself supports checks such
 * as `expectVisible()`, and every child is located inside the container.
 *
 * @example
 * ```ts
 * import { button, definePage, within } from 'pw-booty-strap/pom';
 *
 * const Shop = definePage({
 *     path: '/cart',
 *     sections: {
 *         basket: within((page) => page.getByRole('region', { name: 'Basket' }), {
 *             remove: button('Remove'),
 *         }),
 *     },
 * });
 * await (await web.open(Shop)).basket.remove.click();
 * ```
 *
 * @typeParam TDefinitions - The section's named parts, inferred from `parts`.
 * @param container - Finds the container in the page or parent component.
 * @param parts - The named parts to find inside the container.
 * @returns A section factory for {@link definePage}, or a part for {@link defineComponent}.
 * @public
 */
export function within<TDefinitions extends TParts>(
    container: TPartFactory<Locator>,
    parts: TFreeNames<TDefinitions, TComponentName>,
): TPartFactory<
    TDefinedComponent<TDefinitions> & {
        /** The scoped section's named parts. @internal */
        readonly [WITHIN_PARTS]: readonly string[];
    }
> {
    const sectionClass = defineComponent<TDefinitions>(parts);
    const names = Object.keys(parts);
    return (root) => Object.assign(new sectionClass(container(root)), { [WITHIN_PARTS]: names });
}

/**
 * Reads the named parts of a scoped section, including one built by another copy of the package.
 *
 * @param section - The built section.
 * @returns The names, or an empty list for any other component.
 * @internal
 */
export function withinPartNames(section: object): readonly string[] {
    const names: unknown = Reflect.get(section, WITHIN_PARTS);
    return isUnknownArray(names) ? names.filter((name) => typeof name === 'string') : [];
}
