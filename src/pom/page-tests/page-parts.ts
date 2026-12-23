// Finds the parts of a page object by name: `section.part`, or a section that is one component.

import type { Locator } from '@playwright/test';
import { isRecord } from '../../lib/is-record.ts';
import { isLocator } from '../locator-options.ts';
import type { BasePage } from '../templates/BasePage.ts';
import { pageConfigOf } from '../templates/define-page.ts';

/**
 * Finds the element of a part.
 *
 * @param part - An element or a component of a page object.
 * @returns Its locator, or `undefined` for an object that has none, such as a group of parts.
 */
function locatorOf(part: unknown): Locator | undefined {
    if (typeof part !== 'object' || part === null) {
        return undefined;
    }
    return ['root', 'locator']
        .map((key): unknown => Reflect.get(part, key))
        .find(
            (value): value is Locator =>
                typeof value === 'object' && value !== null && isLocator(value),
        );
}

/**
 * Lists the parts of a page that `definePage` was given.
 *
 * @param page - The page object.
 * @returns The locator of each part, by name. Locators that the class adds itself are left out.
 *
 * @internal
 */
export function partsOf(page: BasePage): ReadonlyMap<string, Locator> {
    const sections = Object.keys(pageConfigOf(page.constructor)?.sections ?? {});
    const parts = sections.flatMap((name): [string, Locator | undefined][] => {
        const section: unknown = Reflect.get(page, name);
        const own = locatorOf(section);
        if (own !== undefined || !isRecord(section)) {
            return [[name, own]];
        }
        return Object.entries(section).map(([part, value]) => [
            `${name}.${part}`,
            locatorOf(value),
        ]);
    });
    return new Map(
        parts.flatMap(([name, locator]) =>
            // A part may match several elements, such as the rows of a list. One is enough.
            locator === undefined ? [] : [[name, locator.first()]],
        ),
    );
}
