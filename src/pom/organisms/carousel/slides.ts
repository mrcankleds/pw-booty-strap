// How a carousel finds its slides and the picker tab of one.

import type { Locator } from '@playwright/test';
import type { TElementDefinition, TRoleDefinition } from '../../atoms/types.ts';
import { isAccessibleName } from '../../atoms/util.ts';
import { quoteCssValue } from '../../base/index.ts';

/**
 * Turns slide names into resolvers that also match hidden slides, as `getByRole` skips them.
 *
 * @param slides - The configured slide definitions, if any.
 * @param items - The configured `slideItems`, which a named slide must be one of or be inside, so
 * that a clone with the same name is not matched.
 * @returns The same names mapped to element definitions.
 *
 * @internal
 */
export function hiddenAwareSlides(
    slides: Readonly<Record<string, TRoleDefinition>> | undefined,
    items: Locator | undefined,
): Record<string, TElementDefinition> {
    return Object.fromEntries(
        Object.entries(slides ?? {}).map(([name, definition]): [string, TElementDefinition] => [
            name,
            isAccessibleName(definition)
                ? (scope) => {
                      const options = { name: definition, exact: true, includeHidden: true };
                      const named = scope.getByRole('group', options);
                      return items === undefined
                          ? named
                          : items.and(named).or(items.getByRole('group', options));
                  }
                : definition,
        ]),
    );
}

/**
 * Finds the picker tab that shows a slide.
 *
 * @remarks
 * A tab whose `aria-controls` names the slide's `id` is used, which stays correct when cloned
 * slides sit among the real ones. Otherwise the tab at the slide's position among all slides
 * is used, which assumes there is one slide per tab.
 *
 * @param picker - The picker tab list.
 * @param slide - The slide locator.
 * @param position - The slide's position among all slides.
 * @returns The tab locator.
 *
 * @internal
 */
export async function tabFor(picker: Locator, slide: Locator, position: number): Promise<Locator> {
    const tabs = picker.getByRole('tab');
    const id = await slide.getAttribute('id');
    if (id !== null && id !== '') {
        const controlling = tabs.and(picker.locator(`[aria-controls~=${quoteCssValue(id)}]`));
        if ((await controlling.count()) > 0) {
            return controlling.first();
        }
    }
    return tabs.nth(position);
}
