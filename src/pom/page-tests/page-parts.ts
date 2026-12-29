// Finds the parts of a page object by name: `section.part`, or a section that is one component. In a
// page that is written by hand, a field that holds an element or a component is a part too.

import type { Locator } from '@playwright/test';
import { isRecord } from '../../lib/values/index.ts';
import { withinPartNames } from '../base/within.ts';
import { isLocator } from '../locator-options.ts';
import { pageConfigOf } from '../templates/define-page.ts';

/** The fields that every page object may have, which are not parts of it. */
const OWN_FIELDS: ReadonlySet<string> = new Set(['api', 'page', 'path', 'root', 'util']);

/** A part, and its element when it has one. */
type TFoundPart = readonly [name: string, locator: Locator | undefined];

/**
 * Checks whether a setting names a page part or its whole section.
 *
 * @param part - The part's name.
 * @param listed - The names in the setting.
 * @returns Whether the setting applies to the part.
 * @internal
 */
export function partIsListed(part: string, listed: readonly string[]): boolean {
    return listed.some((name) => part === name || part.startsWith(`${name}.`));
}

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
 * Finds the element of a field in a page that is written by hand, where it may be a bare locator.
 *
 * @param field - The field.
 * @returns Its locator, or `undefined` when it has none.
 */
function fieldLocatorOf(field: unknown): Locator | undefined {
    return isRecord(field) && isLocator(field) ? field : locatorOf(field);
}

/**
 * Whether an object is a page of its own, or Playwright's `page`. Its parts are not on this page.
 *
 * @param value - The object.
 * @returns `true` for a page.
 */
function isOtherPage(value: Readonly<Record<string, unknown>>): boolean {
    return typeof value['path'] === 'string' || typeof value['goto'] === 'function';
}

/**
 * Lists the parts of a section, or of a field that holds several.
 *
 * @param name - Its name.
 * @param group - The section or field.
 * @param find - Finds the element of a part.
 * @returns The parts.
 */
function partsIn(
    name: string,
    group: unknown,
    find: (part: unknown) => Locator | undefined,
): readonly TFoundPart[] {
    const own = find(group);
    if (!isRecord(group)) {
        return [[name, own]];
    }
    if (own !== undefined) {
        return [
            [name, own],
            ...withinPartNames(group).map(
                (part): TFoundPart => [`${name}.${part}`, find(group[part])],
            ),
        ];
    }
    return Object.entries(group).map(([part, value]) => [`${name}.${part}`, find(value)]);
}

/**
 * Lists the parts of a page: the sections that `definePage` was given, or else the fields that hold
 * an element, a component or a group of them.
 *
 * @param page - The page object.
 * @returns The locator of each part, by name. Locators that a class adds to `definePage` are left out.
 *
 * @internal
 */
export function partsOf(page: object): ReadonlyMap<string, Locator> {
    const config = pageConfigOf(page.constructor);
    const parts =
        config === undefined
            ? Object.entries(page)
                  .filter(([name, field]) => {
                      return !OWN_FIELDS.has(name) && !(isRecord(field) && isOtherPage(field));
                  })
                  .flatMap(([name, field]) => partsIn(name, field, fieldLocatorOf))
            : Object.keys(config.sections ?? {}).flatMap((name) =>
                  partsIn(name, Reflect.get(page, name), locatorOf),
              );
    return new Map(
        parts.flatMap(([name, locator]) =>
            // A part may match several elements, such as the rows of a list. One is enough.
            locator === undefined ? [] : [[name, locator.first()]],
        ),
    );
}
