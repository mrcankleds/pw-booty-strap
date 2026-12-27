// Tells which exports are page objects, and how each is opened: those of `definePage`, those that
// extend `BasePage`, and classes of the project's own that take a `page`.

import type { Page } from '@playwright/test';
import { BaseComponent } from '../base/index.ts';
import { BaseLocator } from '../BaseLocator.ts';
import { BasePage } from '../templates/BasePage.ts';

/**
 * The class of a page object. It may take more than a `page`, if `open` in `page-data.ts` creates it.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export type TPageClass<TPage extends object = object> = new (page: Page, ...args: never[]) => TPage;

/** What the components of this package extend. */
const COMPONENT_BASES = [BaseComponent, BaseLocator] as const;

/** Where a page object is, and how to go there. */
interface IPageAddress {
    /** Its path, when that is known to be where it goes. */
    readonly path: string | undefined;
    /** Goes there. */
    readonly open: () => Promise<unknown>;
}

/**
 * Whether a module's export may be a page object: a class, but not a component of this package.
 *
 * @param value - The export.
 * @returns `true` for such a class. Only a page object of it shows whether it has an address.
 *
 * @internal
 */
export function isPageClass(value: unknown): value is TPageClass {
    if (typeof value !== 'function') {
        return false;
    }
    const prototype: unknown = value.prototype;
    // Only a class has a prototype that cannot be replaced.
    const isClass = Object.getOwnPropertyDescriptor(value, 'prototype')?.writable === false;
    return isClass && !COMPONENT_BASES.some((base) => value === base || prototype instanceof base);
}

/**
 * Finds out how to open a page object: with its own `goto()`, or else by its `path`.
 *
 * @param page - The page object.
 * @param browser - The browser page.
 * @returns Its address, or `undefined` when it does not say where it is.
 *
 * @internal
 */
export function addressOf(page: object, browser: Page): IPageAddress | undefined {
    const written: unknown = Reflect.get(page, 'path');
    const path = typeof written === 'string' ? written : undefined;
    if (page instanceof BasePage) {
        // A base class of the project may leave the path to others.
        return path === undefined ? undefined : { path, open: async () => page.goto() };
    }
    const goto: unknown = Reflect.get(page, 'goto');
    if (typeof goto === 'function' && goto.length === 0) {
        // It may put more in front of the path, so the path alone is not where it goes.
        return {
            path: undefined,
            open: async (): Promise<unknown> => {
                const opened: unknown = await Reflect.apply(goto, page, []);
                return opened;
            },
        };
    }
    return path === undefined ? undefined : { path, open: async () => browser.goto(path) };
}
