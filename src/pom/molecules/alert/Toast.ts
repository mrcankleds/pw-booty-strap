import { expect } from '@playwright/test';
import type { Element } from '../../atoms/Element.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { itemNamed } from '../../base/index.ts';
import type { TAssertionOptions, TConfigElements, TUnnamedConfig } from '../../base/index.ts';
import { Alert } from './Alert.ts';
import type { IAlertConfig } from './types.ts';

/**
 * A transient notification that may disappear on its own or after an action.
 *
 * @remarks
 * Toasts are usually found by role `status` (polite) or `alert` (assertive) plus their text, for
 * example `page.getByRole('status').filter({ hasText: 'Saved' })`. Everything on {@link Alert}
 * applies; this adds the waits that toasts need.
 *
 * @typeParam TConfig - The toast configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const toast = new Toast(page.getByRole('status').filter({ hasText: 'Deleted' }), {
 *     elements: { undo: button('Undo') },
 * });
 * await toast.expectVisible();
 * await toast.expectAutoDismissed({ timeout: 8_000 });
 * ```
 *
 * @public
 */
export class Toast<
    TConfig extends IAlertConfig = TUnnamedConfig<IAlertConfig>,
> extends Alert<TConfig> {
    /**
     * Asserts that the toast is seen and then disappears without any interaction.
     *
     * @remarks
     * Call it while the toast is still on screen or before it appears: a toast that has already
     * gone counts as never seen, so a missing toast cannot pass.
     *
     * @param options - How long to wait for the toast to appear, and again for it to disappear;
     * set it above the application's auto-dismiss delay.
     * @throws An assertion error if the toast is not seen, or is still visible, at the timeout.
     */
    public async expectAutoDismissed(options?: TAssertionOptions): Promise<void> {
        await expect(
            this.root,
            'Toast was not seen, so its dismissal cannot be checked',
        ).toBeVisible(options);
        await this.expectHidden(options);
    }

    /**
     * Clicks one of the toast's elements, such as an Undo button, and waits for the toast to disappear.
     *
     * @param name - The element's name in `elements`, such as `'undo'`.
     */
    public async action(name: keyof TElementInstances<TConfigElements<TConfig>>): Promise<void> {
        const element: Element = itemNamed('Toast', this.elements, name);
        await element.locator.click();
        await this.expectHidden();
    }
}
