import { expect } from '@playwright/test';
import type { Button } from '../atoms/button/index.ts';
import type { TAssertionOptions } from '../locator-options.ts';
import { BaseComponent } from './BaseComponent.ts';

/**
 * A component that is open while its root is visible and closed while it is hidden or detached,
 * such as a dialog, drawer, popover or sheet.
 *
 * @remarks
 * Supplies the shared open/closed checks so each subclass only implements how it opens and
 * closes. Components whose state lives elsewhere (a menu reads its trigger's `aria-expanded`)
 * should extend {@link BaseComponent} directly instead.
 *
 * @example
 * ```ts
 * class Popover extends OpenableComponent {
 *     public async close(): Promise<void> {
 *         await this.pressEscape();
 *     }
 * }
 * ```
 *
 * @typeParam TLocators - The component's named locators.
 * @public
 */
export abstract class OpenableComponent<
    TLocators extends object = object,
> extends BaseComponent<TLocators> {
    /**
     * Reports whether the component's root is currently visible.
     *
     * @remarks
     * An immediate check; use {@link OpenableComponent.expectOpen} when the component is about to
     * appear after an asynchronous action.
     *
     * @returns `true` when the root is visible.
     */
    public async isOpen(): Promise<boolean> {
        return await this.root.isVisible();
    }

    /**
     * Reports whether the component's root is currently hidden or detached.
     *
     * @remarks
     * An immediate check; use {@link OpenableComponent.expectClosed} when the component is about
     * to disappear after an asynchronous action.
     *
     * @returns `true` when the root is not visible.
     */
    public async isClosed(): Promise<boolean> {
        return !(await this.isOpen());
    }

    /**
     * Asserts that the component's root is visible, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the root is still hidden at the timeout.
     */
    public async expectOpen(options?: TAssertionOptions): Promise<void> {
        await expect(this.root).toBeVisible(options);
    }

    /**
     * Asserts that the component's root is hidden or detached, retrying until it is or the
     * timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the root is still visible at the timeout.
     */
    public async expectClosed(options?: TAssertionOptions): Promise<void> {
        await expect(this.root).toBeHidden(options);
    }

    /**
     * Asserts that keyboard focus is on the root or one of its descendants, retrying.
     *
     * @param options - How long to retry.
     * @throws An assertion error if focus stays outside the component at the timeout.
     */
    public async expectFocusInside(options?: TAssertionOptions): Promise<void> {
        const focused = this.root.page().locator(':focus');
        await expect(
            this.root.locator(':focus').or(this.root.and(focused)),
            'Expected focus to be inside the component',
        ).toHaveCount(1, options);
    }

    /**
     * Presses Escape, then waits for the component to close.
     *
     * @remarks
     * Call this only while the component is open: otherwise Escape would dismiss whatever else is.
     *
     * @throws An assertion error if it is still open at the timeout.
     */
    protected async pressEscape(): Promise<void> {
        await this.root.page().keyboard.press('Escape');
        await this.expectClosed();
    }

    /**
     * Waits for the component to open, so that closing one that never opened fails with a clear
     * message.
     *
     * @remarks
     * Call this first in the `close()` of a component without a trigger of its own. A component
     * that has a working `open()` does nothing when it is already closed instead.
     *
     * @param component - The component name used in the message, such as `"Dialog"`.
     * @param options - How long to wait.
     * @throws An assertion error starting `<component> is not open` if it is still closed at the
     * timeout.
     */
    protected async requireOpen(component: string, options?: TAssertionOptions): Promise<void> {
        await expect(this.root, `${component} is not open`).toBeVisible(options);
    }

    /**
     * Clicks a trigger unless the component is already open, then waits for it to open.
     *
     * @param trigger - The button that opens the component.
     * @throws An assertion error if it is not open at the timeout.
     */
    protected async openWith(trigger: Button): Promise<void> {
        if (!(await this.isOpen())) {
            await trigger.click();
        }
        await this.expectOpen();
    }

    /**
     * Clicks a button that closes the component, or presses Escape when there is none, then waits
     * for it to close.
     *
     * @remarks
     * Call this only while the component is open, as with
     * {@link OpenableComponent.pressEscape}.
     *
     * @param button - The close control, if the component has one.
     * @throws An assertion error if it is still open at the timeout.
     */
    protected async closeWith(button: Button | undefined): Promise<void> {
        if (button === undefined) {
            await this.pressEscape();
            return;
        }
        await button.click();
        await this.expectClosed();
    }
}
