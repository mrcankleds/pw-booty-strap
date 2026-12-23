import { expect, type Locator } from '@playwright/test';
import type { TAssertionOptions } from '../locator-options.ts';
import { BaseComponent } from './BaseComponent.ts';

/** The attribute that carries a popup control's open state. */
const EXPANDED_ATTRIBUTE = 'aria-expanded';

/** What is read of an element in the browser. The package is compiled without the DOM's types. */
interface IWithAttributes {
    /** Reads an attribute, or `null` without it. */
    readonly getAttribute: (name: string) => string | null;
}

/** Matches an element itself, when it is not marked as expanded. */
const NOT_EXPANDED_SELF = `xpath=self::*[not(@${EXPANDED_ATTRIBUTE}="true")]`;

/**
 * A component whose popup is opened by a control that carries `aria-expanded`, such as a menu
 * button, a select-only combobox or an editable combobox.
 *
 * @remarks
 * Supplies the shared open/close behaviour so each subclass only names its control and its
 * popup. The state is read from the control's `aria-expanded`, so it is correct even while the
 * popup animates; the assertions also check the popup's visibility. Components that are open
 * while their own root is visible should extend {@link OpenableComponent} instead.
 *
 * Some libraries, such as MUI and Radix, hide the rest of the page from assistive technology while
 * a popup is open. A control that was found by its role is then not found. In that case the visible
 * popup shows that it is open.
 *
 * {@link ExpandableComponent.close} presses Escape on the page; override
 * {@link ExpandableComponent.dismiss} when Escape must go to a specific element.
 *
 * @example
 * ```ts
 * class Disclosure extends ExpandableComponent {
 *     protected override get control(): Locator {
 *         return this.root.getByRole('button');
 *     }
 *     protected override get popup(): Locator {
 *         return this.root.getByRole('region');
 *     }
 * }
 * ```
 *
 * @typeParam TLocators - The component's named locators.
 * @public
 */
export abstract class ExpandableComponent<
    TLocators extends object = object,
> extends BaseComponent<TLocators> {
    /** The element that opens the popup and carries `aria-expanded`. */
    protected abstract get control(): Locator;

    /** The popup that the control shows and hides. */
    protected abstract get popup(): Locator;

    /**
     * Opens the popup by clicking the control; does nothing if it is already open.
     *
     * @throws An assertion error if the control is not expanded or the popup does not appear.
     */
    public async open(): Promise<void> {
        if (!(await this.isOpen())) {
            await this.control.click();
        }
        await this.expectOpen();
    }

    /**
     * Closes the popup with {@link ExpandableComponent.dismiss}; does nothing if it is already
     * closed.
     *
     * @throws An assertion error if the control stays expanded or the popup stays visible.
     */
    public async close(): Promise<void> {
        if (!(await this.isOpen())) {
            return;
        }
        await this.dismiss();
        await this.expectClosed();
    }

    /**
     * Reports whether the control is currently expanded.
     *
     * @remarks
     * An immediate check; use {@link ExpandableComponent.expectOpen} when the popup is about to
     * appear after an asynchronous action.
     *
     * @returns `true` when the control's `aria-expanded` is `"true"`, or when the popup is visible
     * and hides the control from assistive technology.
     */
    public async isOpen(): Promise<boolean> {
        await this.control.or(this.popup).first().waitFor({ state: 'attached' });
        // Read in one go, because a popup that is just opening can hide the control in between.
        const [state, ...others] = await this.control.evaluateAll(
            (controls: readonly IWithAttributes[], name): (string | null)[] =>
                controls.map((control) => control.getAttribute(name)),
            EXPANDED_ATTRIBUTE,
        );
        if (state === undefined) {
            return await this.popup.isVisible();
        }
        // With several matches, Playwright's own error says which they are.
        const single =
            others.length === 0 ? state : await this.control.getAttribute(EXPANDED_ATTRIBUTE);
        return single === 'true';
    }

    /**
     * Reports whether the control is currently collapsed.
     *
     * @remarks
     * An immediate check; use {@link ExpandableComponent.expectClosed} when the popup is about to
     * close after an asynchronous action.
     *
     * @returns The opposite of {@link ExpandableComponent.isOpen}.
     */
    public async isClosed(): Promise<boolean> {
        return !(await this.isOpen());
    }

    /**
     * Asserts that the popup is visible and the control is expanded, retrying until both hold or
     * the timeout passes. A control that the popup hides from assistive technology is not checked.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if either still fails at the timeout.
     */
    public async expectOpen(options?: TAssertionOptions): Promise<void> {
        await expect(this.popup).toBeVisible(options);
        await expect(
            this.control.locator(NOT_EXPANDED_SELF),
            'The popup is visible, but its control does not have aria-expanded="true"',
        ).toHaveCount(0, options);
    }

    /**
     * Asserts that the control is collapsed and the popup is hidden, retrying until both hold or
     * the timeout passes. A control without `aria-expanded` is collapsed too, because some libraries
     * only set it while the popup is open.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if either still fails at the timeout.
     */
    public async expectClosed(options?: TAssertionOptions): Promise<void> {
        await expect(this.control).not.toHaveAttribute(EXPANDED_ATTRIBUTE, 'true', options);
        await expect(this.popup).toBeHidden(options);
    }

    /**
     * Asks the popup to close. Called by {@link ExpandableComponent.close} only while it is open.
     *
     * @remarks
     * Presses Escape on the page, which reaches whichever element has focus. Override it when
     * Escape must be pressed on a particular element.
     */
    protected async dismiss(): Promise<void> {
        await this.root.page().keyboard.press('Escape');
    }
}
