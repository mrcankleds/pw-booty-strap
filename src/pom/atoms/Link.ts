import { expect } from '@playwright/test';
import { Element } from './Element.ts';
import type { TAriaRole } from './types.ts';
import type { TAssertionOptions } from '../locator-options.ts';

/** The attribute that holds a link's destination. */
const HREF_ATTRIBUTE = 'href';
/** The attribute that marks a link as the current item in a set. */
const CURRENT_ATTRIBUTE = 'aria-current';
/** Matches any `aria-current` value other than `"false"`. */
const CURRENT_PATTERN = /^(?!false$).+/;

/**
 * A semantic wrapper for an element with the `link` role.
 *
 * @remarks
 * {@link Link.href} and {@link Link.isCurrent} read once and do not retry, whereas the `expect*`
 * methods retry until they pass or time out. Following the link is just {@link Link.click}.
 *
 * @example
 * ```ts
 * const docs = new Link(page.getByRole('link', { name: 'Docs' }));
 * await docs.expectHref('/docs');
 * await docs.click();
 * ```
 *
 * @public
 */
export class Link extends Element {
    /** The ARIA role that `defineElement` finds this element by when given an accessible name. */
    public static readonly ROLE: TAriaRole = 'link';

    /**
     * Reads the link's `href` attribute exactly as authored (not resolved against the page URL).
     *
     * @returns The attribute value, or `null` if the link has no `href`.
     * @throws A Playwright `TimeoutError` if the link does not exist in time.
     */
    public async href(): Promise<string | null> {
        return await this.locator.getAttribute(HREF_ATTRIBUTE);
    }

    /**
     * Asserts the link's `href` attribute, retrying until it matches or the timeout passes.
     *
     * @param href - A string (exact match) or a regular expression.
     * @param options - How long to retry.
     * @throws An assertion error if the `href` still differs at the timeout.
     */
    public async expectHref(href: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(HREF_ATTRIBUTE, href, options);
    }

    /**
     * Reports whether the link is marked as the current item.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer {@link Link.expectCurrent}.
     *
     * @returns `true` if `aria-current` is present and not `"false"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the link does not exist in time.
     */
    public async isCurrent(): Promise<boolean> {
        const value = await this.locator.getAttribute(CURRENT_ATTRIBUTE);
        return value !== null && value !== 'false';
    }

    /**
     * Asserts that the link is the current item, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-current` is still missing or `"false"` at the timeout.
     */
    public async expectCurrent(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(CURRENT_ATTRIBUTE, CURRENT_PATTERN, options);
    }

    /**
     * Asserts that the link is not the current item, retrying until it is not or the timeout passes.
     *
     * @remarks
     * A missing `aria-current` attribute counts as not current.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the link is still current at the timeout.
     */
    public async expectNotCurrent(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(CURRENT_ATTRIBUTE, CURRENT_PATTERN, options);
    }
}
