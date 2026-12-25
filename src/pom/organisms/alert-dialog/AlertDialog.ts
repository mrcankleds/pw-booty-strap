import { expect, type Locator } from '@playwright/test';
import { spacedText } from '../../../lib/text-pattern.ts';
import { createButton } from '../../atoms/button/index.ts';
import type { Button } from '../../atoms/button/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import {
    assertUniqueLocatorNames,
    byId,
    createExtraElements,
    createPartMap,
    definedOnly,
    expectExactText,
    expectPartialText,
    OpenableComponent,
} from '../../base/index.ts';
import type { TAssertionOptions, TConfigElements, TInferableConfig } from '../../base/index.ts';
import type { TAlertDialogLocators, IAlertDialogConfig } from './types.ts';

/** The elements that hold a message: at least one. */
type TMessageParts = readonly [Locator, ...Locator[]];

/** Says that there is no message to read. */
const NO_MESSAGE =
    'AlertDialog has no message. Pass `message` or set aria-describedby on the dialog.';

/** Optional structural locators exposed under the same name as their configuration key. */
const ALERT_DIALOG_PARTS = ['message'] as const;

/**
 * A modal alert dialog (`role="alertdialog"`) that asks for confirmation before continuing.
 *
 * @remarks
 * `root` is the alert dialog element itself, usually `page.getByRole('alertdialog')`, optionally
 * narrowed with `{ name }`. It does not extend `Dialog` because an alert dialog has no close
 * button: it is dismissed by {@link AlertDialog.confirm} or {@link AlertDialog.cancel}, each of
 * which waits for the dialog to close.
 *
 * The message defaults to the element(s) referenced by the dialog's `aria-describedby`, read when
 * {@link AlertDialog.message} or {@link AlertDialog.expectMessage} runs. Pass `message` when the
 * dialog does not set that attribute.
 *
 * @typeParam TConfig - The alert dialog configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const alert = new AlertDialog(page.getByRole('alertdialog', { name: 'Delete file' }), {
 *     confirmButton: 'Delete',
 *     cancelButton: 'Cancel',
 * });
 * await alert.expectOpen();
 * await alert.expectMessage(/cannot be undone/);
 * await alert.confirm();
 * ```
 *
 * @public
 */
export class AlertDialog<TConfig extends IAlertDialogConfig> extends OpenableComponent<
    TAlertDialogLocators<TConfig>
> {
    /** The confirming control. */
    private readonly confirmControl: Button;
    /** The cancelling control, when configured. */
    private readonly cancelControl: Button | undefined;
    /** The configured message locator, when overridden. */
    private readonly messageOverride: Locator | undefined;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates an alert dialog from its root and a control configuration.
     *
     * @param root - The locator for the alert dialog element.
     * @param config - The confirm and optional cancel buttons, message and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IAlertDialogConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IAlertDialogConfig, IAlertDialogConfig>,
    ) {
        const extra = createExtraElements<TConfig>(root, config);
        const parts = createPartMap(root, config, ALERT_DIALOG_PARTS);
        assertUniqueLocatorNames('AlertDialog', [
            ['confirmButton', 'confirmButton'],
            ...(config.cancelButton === undefined
                ? []
                : [['cancelButton', 'cancelButton'] as const]),
            ...extra.sources,
            ...parts.sources,
        ]);
        const confirmControl = createButton(root, config.confirmButton);
        const cancelControl =
            config.cancelButton === undefined ? undefined : createButton(root, config.cancelButton);
        const locators: TAlertDialogLocators<TConfig> = {
            confirmButton: confirmControl.locator,
            ...definedOnly({ cancelButton: cancelControl?.locator }),
            ...parts.locators,
            ...extra.locators,
        };

        super(root, locators);
        this.confirmControl = confirmControl;
        this.cancelControl = cancelControl;
        this.messageOverride = parts.locators.message;
        this.elements = extra.elements;
    }

    /**
     * Waits for the dialog to open, clicks the confirm button, then waits for the dialog to close.
     *
     * @throws An assertion error starting `Alert dialog is not open` if it never opens, or if it
     * is still visible after the click at the timeout.
     */
    public async confirm(): Promise<void> {
        await this.requireOpen('Alert dialog');
        await this.closeWith(this.confirmControl);
    }

    /**
     * Waits for the dialog to open, clicks the cancel button, then waits for the dialog to close.
     *
     * @throws If no `cancelButton` is configured, or an assertion error if the dialog never opens
     * or is still visible after the click at the timeout.
     */
    public async cancel(): Promise<void> {
        if (this.cancelControl === undefined) {
            throw new Error(
                'AlertDialog has no cancel button configured. Pass `cancelButton` to use cancel().',
            );
        }
        await this.requireOpen('Alert dialog');
        await this.closeWith(this.cancelControl);
    }

    /**
     * Reads the message text once, without retrying.
     *
     * @returns The message element's `innerText`. When `aria-describedby` names several elements,
     * their texts are joined with a space, in the order of the ids.
     * @throws If no `message` is configured and the dialog has no `aria-describedby`.
     */
    public async message(): Promise<string> {
        const parts = await this.messageParts();
        const texts = await Promise.all(parts.map(async (part) => part.innerText()));
        return texts.join(' ');
    }

    /**
     * Asserts that the message contains the text, retrying until it does or the timeout passes.
     *
     * @param text - The expected text or pattern.
     * @param options - How long to retry.
     * @throws If no `message` is configured and the dialog has no `aria-describedby`, or an
     * assertion error if the dialog is missing or the text is still missing at the timeout.
     */
    public async expectMessage(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        const [part, ...others] = await this.requireMessage(options);
        if (others.length === 0) {
            await expectPartialText(part, text, options);
            return;
        }
        const pattern = typeof text === 'string' ? new RegExp(spacedText(text), 'u') : text;
        await expect(this.root).toHaveAccessibleDescription(pattern, options);
    }

    /**
     * Asserts that the whole message matches, retrying until it does or the timeout passes.
     *
     * @remarks
     * A regular expression matches part of the message unless it has `^` and `$`.
     *
     * @param text - The whole message or a pattern.
     * @param options - How long to retry.
     * @throws If no `message` is configured and the dialog has no `aria-describedby`, or an
     * assertion error if the dialog is missing or the message still differs at the timeout.
     */
    public async expectExactMessage(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        const [part, ...others] = await this.requireMessage(options);
        if (others.length === 0) {
            await expectExactText(part, text, options);
            return;
        }
        // Playwright joins the described elements itself, in the order of their ids.
        await expect(this.root).toHaveAccessibleDescription(text, options);
    }

    /**
     * Waits for the dialog to be on the page and, without a configured message, for its
     * `aria-describedby`, then finds the message.
     *
     * @param options - How long to wait for each.
     * @returns The locators of the message's elements.
     * @throws If the dialog is missing or has no message.
     */
    private async requireMessage(options?: TAssertionOptions): Promise<TMessageParts> {
        await expect(this.root, 'Alert dialog is not on the page').toBeAttached(options);
        if (this.messageOverride === undefined) {
            // Some libraries only add it once the message has been rendered.
            await expect(this.root, NO_MESSAGE).toHaveAttribute('aria-describedby', /\S/u, options);
        }
        return await this.messageParts();
    }

    /**
     * Finds the message: the configured override, else every element in `aria-describedby`.
     *
     * @returns The locators of the message's elements, in the order of the ids.
     * @throws If neither is available.
     */
    private async messageParts(): Promise<TMessageParts> {
        if (this.messageOverride !== undefined) {
            return [this.messageOverride];
        }
        const ids = (await this.root.getAttribute('aria-describedby'))?.split(/\s+/u) ?? [];
        const [first, ...rest] = ids.filter((id) => id !== '');
        if (first === undefined) {
            throw new Error(NO_MESSAGE);
        }
        return [byId(this.root, first), ...rest.map((id) => byId(this.root, id))];
    }
}
