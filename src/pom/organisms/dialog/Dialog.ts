import type { Locator } from '@playwright/test';
import { createButton } from '../../atoms/button/index.ts';
import type { Button } from '../../atoms/button/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { OpenableComponent } from '../../base/index.ts';
import type { TConfigElements, TInferableConfig } from '../../base/index.ts';
import { assertUniqueLocatorNames, createExtraElements, createPartMap } from '../../base/index.ts';
import type { IDialogConfig, TDialogLocators } from './types.ts';

/** Optional structural locators a dialog exposes under the same name as their configuration key. */
const DIALOG_PARTS = ['header', 'body', 'footer'] as const;

/**
 * A reusable, dismissible dialog with its own named elements.
 *
 * @example
 * ```ts
 * import { Dialog, button, textInput } from 'pw-booty-strap/pom';
 *
 * const dialog = new Dialog(page.getByRole('dialog', { name: 'Rename file' }), {
 *     closeButton: 'Close',
 *     elements: { name: textInput('Name'), save: button('Save') },
 * });
 * await dialog.expectOpen();
 * await dialog.elements.name.fill('report.pdf');
 * await dialog.elements.save.click();
 * await dialog.close(); // or: await dialog.closeWithEscape();
 * ```
 *
 * To reuse a dialog, write its configuration once and extend the class with its type:
 *
 * ```ts
 * import { button, Dialog, textInput } from 'pw-booty-strap/pom';
 * import type { Locator } from '@playwright/test';
 *
 * const RENAME = {
 *     closeButton: 'Close',
 *     elements: { name: textInput('Name'), save: button('Save') },
 * };
 *
 * class RenameDialog extends Dialog<typeof RENAME> {
 *     public constructor(root: Locator) {
 *         super(root, RENAME);
 *     }
 *
 *     public async rename(name: string): Promise<void> {
 *         await this.elements.name.fill(name);
 *         await this.elements.save.click();
 *     }
 * }
 *
 * const renameDialog = new RenameDialog(page.getByRole('dialog', { name: 'Rename file' }));
 * await renameDialog.rename('report.pdf');
 * ```
 *
 * @typeParam TConfig - The dialog configuration, inferred from the constructor argument.
 * @public
 */
export class Dialog<TConfig extends IDialogConfig> extends OpenableComponent<
    TDialogLocators<TConfig>
> {
    /** The required semantic close control used by {@link Dialog.close}. */
    private readonly closeButton: Button;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a dialog from its container and a concise control configuration.
     *
     * @param container - The locator for the dialog's outermost element.
     * @param config - The close control, and any content parts and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(container: Locator, config: TInferableConfig<TConfig, IDialogConfig>);
    public constructor(container: Locator, config: TInferableConfig<IDialogConfig, IDialogConfig>) {
        const extra = createExtraElements<TConfig>(container, config);
        const closeButton = createButton(container, config.closeButton);
        const parts = createPartMap(container, config, DIALOG_PARTS);
        assertUniqueLocatorNames('Dialog', [
            ['closeButton', 'closeButton'],
            ...extra.sources,
            ...parts.sources,
        ]);
        const locators: TDialogLocators<TConfig> = {
            closeButton: closeButton.locator,
            ...extra.locators,
            ...parts.locators,
        };

        super(container, locators);
        this.closeButton = closeButton;
        this.elements = extra.elements;
    }

    /**
     * Waits for the dialog to open, clicks the close button, then waits for the dialog container to
     * disappear.
     *
     * @remarks
     * A dialog has no trigger of its own, so this never does nothing: a dialog that is still
     * opening is closed once it appears.
     *
     * @throws An assertion error starting `Dialog is not open` if it does not open in time, or if
     * it is still visible at the timeout after the click.
     */
    public async close(): Promise<void> {
        await this.requireOpen('Dialog');
        await this.closeWith(this.closeButton);
    }

    /**
     * Waits for the dialog to open, presses Escape, then waits for the dialog to disappear.
     *
     * @remarks
     * Escape goes to the element that has focus, which a modal dialog keeps inside itself.
     *
     * @throws An assertion error starting `Dialog is not open` if it does not open in time, or if
     * it is still visible at the timeout after the key press.
     */
    public async closeWithEscape(): Promise<void> {
        await this.requireOpen('Dialog');
        await this.pressEscape();
    }
}
