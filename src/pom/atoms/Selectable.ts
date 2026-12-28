import { expect } from '@playwright/test';
import { Element } from './Element.ts';
import type { TAssertionOptions } from '../locator-options.ts';

/** The attribute that reports whether an element is selected. */
export const SELECTED_ATTRIBUTE = 'aria-selected';

/**
 * A shared base for elements that report through `aria-selected` whether they are selected: options,
 * rows, tabs and tree items.
 *
 * @remarks
 * {@link Selectable.isSelected} reads once and does not retry, whereas the `expect*` methods retry
 * until they pass or time out. How an element is selected differs, so `select` is left to
 * the subclasses. {@link GridCell} has the same methods, but extends {@link Cell}.
 *
 * @example
 * ```ts
 * import { Selectable } from 'pw-booty-strap/pom';
 *
 * const chip = new Selectable(page.getByRole('option', { name: 'Vegetarian' }));
 * await chip.click();
 * await chip.expectSelected();
 * ```
 *
 * @public
 */
export class Selectable extends Element {
    /**
     * Reports whether the element is currently selected.
     *
     * @remarks
     * This reads once and does not retry. To check the state, prefer
     * {@link Selectable.expectSelected}.
     *
     * @returns `true` if `aria-selected` is `"true"`; otherwise `false`.
     * @throws A Playwright `TimeoutError` if the element does not exist in time.
     */
    public async isSelected(): Promise<boolean> {
        return (await this.locator.getAttribute(SELECTED_ATTRIBUTE)) === 'true';
    }

    /**
     * Asserts that the element is selected, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still not `"true"` at the timeout.
     */
    public async expectSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }

    /**
     * Asserts that the element is not selected, retrying until it is not or the timeout passes.
     *
     * @remarks
     * A missing `aria-selected` attribute counts as not selected.
     *
     * @param options - How long to retry.
     * @throws An assertion error if `aria-selected` is still `"true"` at the timeout.
     */
    public async expectNotSelected(options?: TAssertionOptions): Promise<void> {
        await expect(this.locator).not.toHaveAttribute(SELECTED_ATTRIBUTE, 'true', options);
    }
}
