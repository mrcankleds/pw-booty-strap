import { expect, type Locator } from '@playwright/test';
import type { TAssertionOptions } from '../locator-options.ts';

/**
 * The constructor arguments after `root`: the locators are required only when `TLocators` has a
 * required member, and optional otherwise.
 *
 * @typeParam TLocators - The component's named locators.
 *
 * @public
 */
export type TBaseComponentArgs<TLocators extends object> =
    // `Partial<T>` is assignable to `T` only when every property of `T` is already optional.
    Partial<TLocators> extends TLocators ? [locators?: TLocators] : [locators: TLocators];

/**
 * A reusable piece of a page, such as a header, a form or a table row.
 *
 * @remarks
 * A component is rooted at one locator and only searches inside it, so two copies of the same
 * component on a page never interfere. Extend it and expose the actions and checks a test needs.
 * Use Playwright's locator methods on `root`, and wrap a locator with {@link BaseLocator} when its
 * added helpers are useful. Components can contain other components.
 *
 * @example
 * ```ts
 * class LoginForm extends BaseComponent {
 *     private readonly email = this.root.getByLabel('Email');
 *     private readonly submit = this.root.getByRole('button', { name: 'Sign in' });
 *
 *     public async signIn(email: string): Promise<void> {
 *         await this.email.fill(email);
 *         await this.submit.click();
 *     }
 * }
 * ```
 *
 * @public
 */
export abstract class BaseComponent<TLocators extends object = object> {
    /** The element that contains the whole component. */
    public readonly root: Locator;
    /** The locators supplied to this component. */
    public readonly locators: TLocators;

    /**
     * Creates a component rooted at one element.
     *
     * @param root - The locator for the component's outermost element.
     * @param args - Named locators used by the component's helpers; required when `TLocators`
     * has required members.
     */
    public constructor(root: Locator, ...args: TBaseComponentArgs<TLocators>) {
        this.root = root;
        // Copying into a fresh object keeps the type of the supplied locators without an assertion.
        this.locators = Object.assign({}, args[0]);
    }

    /**
     * Reports whether the component is visible right now, without retrying.
     *
     * @remarks
     * To check that it appears or disappears, prefer {@link BaseComponent.expectVisible} and
     * {@link BaseComponent.expectHidden}.
     *
     * @returns `true` if the component is on the page and visible; otherwise `false`.
     */
    public async isVisible(): Promise<boolean> {
        return await this.root.isVisible();
    }

    /**
     * Asserts that the component is visible, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the component is still not visible at the timeout.
     */
    public async expectVisible(options?: TAssertionOptions): Promise<void> {
        await expect(this.root).toBeVisible(options);
    }

    /**
     * Asserts that the component is hidden or not on the page, retrying until it is or the timeout
     * passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the component is still visible at the timeout.
     */
    public async expectHidden(options?: TAssertionOptions): Promise<void> {
        await expect(this.root).toBeHidden(options);
    }

    /**
     * Returns a supplied locator or throws a descriptive error when it is missing.
     *
     * @param key - The locator key to read.
     * @returns The supplied locator.
     */
    protected requireLocator<K extends keyof TLocators>(key: K): NonNullable<TLocators[K]> {
        const locator = this.locators[key];
        if (locator == null) {
            throw new Error(`Locator "${String(key)}" was not provided to the component.`);
        }
        return locator;
    }
}
