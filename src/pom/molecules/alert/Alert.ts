import { expect, type Locator } from '@playwright/test';
import { createButton } from '../../atoms/button/index.ts';
import type { Button } from '../../atoms/button/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import {
    assertUniqueLocatorNames,
    BaseComponent,
    createExtraElements,
    createPartMap,
    definedOnly,
    expectExactText,
    expectPartialText,
    partSources,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import type { IAlertConfig, TAlertLocators } from './types.ts';

/** Optional text parts an alert exposes in `locators` under their configuration key. */
const ALERT_PARTS = ['title', 'message'] as const;

/**
 * An inline notification: a message, optionally with a title, severity, dismiss button and
 * extra elements such as an Undo button.
 *
 * @remarks
 * Anchor the alert on its live region: `page.getByRole('alert')` for assertive messages or
 * `page.getByRole('status')` for polite ones. When several are on screen, narrow the root with
 * `.filter({ hasText: 'Saved' })` so each `Alert` targets one notification.
 *
 * @typeParam TConfig - The alert configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const alert = new Alert(page.getByRole('alert').filter({ hasText: 'Deleted' }), {
 *     dismissButton: 'Close',
 *     elements: { undo: button('Undo') },
 *     severityAttribute: 'data-kind',
 * });
 * await alert.expectMessage('Item deleted');
 * await alert.expectSeverity('success');
 * await alert.elements.undo.click();
 *
 * // Every part is optional, so the root alone is enough.
 * await new Alert(page.getByRole('status')).expectExactMessage('Profile saved');
 * ```
 *
 * @public
 */
export class Alert<
    TConfig extends IAlertConfig = TUnnamedConfig<IAlertConfig>,
> extends BaseComponent<TAlertLocators<TConfig>> {
    /** The dismiss button, when one was configured. */
    private readonly dismissControl: Button | undefined;
    /** The attribute that carries the severity, when configured. */
    private readonly severityAttribute: string | undefined;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates an alert that has none of the optional parts.
     *
     * @param root - The locator for the alert's live region (`alert` or `status`).
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates an alert from its root and a configuration of its optional parts.
     *
     * @param root - The locator for the alert's live region (`alert` or `status`).
     * @param config - The optional dismiss button, title, message, severity
     * attribute and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IAlertConfig>);
    public constructor(root: Locator, config: TInferableConfig<IAlertConfig, IAlertConfig> = {}) {
        const extra = createExtraElements<TConfig>(root, config);
        const parts = createPartMap(root, config, ALERT_PARTS);
        assertUniqueLocatorNames('Alert', [
            ...partSources(config, ['dismissButton']),
            ...parts.sources,
            ...extra.sources,
        ]);
        const dismissControl =
            config.dismissButton === undefined
                ? undefined
                : createButton(root, config.dismissButton);
        const locators: TAlertLocators<TConfig> = {
            ...definedOnly({ dismissButton: dismissControl?.locator }),
            ...parts.locators,
            ...extra.locators,
        };

        super(root, locators);
        this.dismissControl = dismissControl;
        this.severityAttribute = config.severityAttribute;
        this.elements = extra.elements;
    }

    /**
     * Clicks the dismiss button and waits for the alert to disappear.
     *
     * @throws If no `dismissButton` was configured.
     */
    public async dismiss(): Promise<void> {
        if (this.dismissControl === undefined) {
            throw new Error('Alert has no dismissButton configured, so it cannot be dismissed.');
        }
        await this.dismissControl.click();
        await this.expectHidden();
    }

    /**
     * Asserts that the message contains the text, retrying until it does.
     *
     * @remarks
     * Uses the configured `message` element, or the whole alert when none was configured.
     *
     * @param text - The expected text or pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the text is still missing at the timeout.
     */
    public async expectMessage(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expectPartialText(this.locators.message ?? this.root, text, options);
    }

    /**
     * Asserts that the whole message matches, retrying until it does.
     *
     * @remarks
     * Uses the configured `message` element, or the whole alert, including its title and buttons,
     * when none was configured. A regular expression matches part of the text unless it has `^`
     * and `$`.
     *
     * @param text - The whole message or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the message still differs at the timeout.
     */
    public async expectExactMessage(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectExactText(this.locators.message ?? this.root, text, options);
    }

    /**
     * Asserts that the title contains the text, retrying until it does.
     *
     * @remarks
     * Uses the configured `title` element, or the whole alert when none was configured.
     *
     * @param text - The expected text or pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the text is still missing at the timeout.
     */
    public async expectTitle(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expectPartialText(this.locators.title ?? this.root, text, options);
    }

    /**
     * Asserts that the whole title matches, retrying until it does.
     *
     * @remarks
     * Uses the configured `title` element, or the whole alert when none was configured. A regular
     * expression matches part of the text unless it has `^` and `$`.
     *
     * @param text - The whole title or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the title still differs at the timeout.
     */
    public async expectExactTitle(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectExactText(this.locators.title ?? this.root, text, options);
    }

    /**
     * Reads the current message text.
     *
     * @remarks
     * Uses the configured `message` element, or the whole alert when none was configured. This
     * waits for the element to exist but does not retry on content.
     *
     * @returns The trimmed `innerText`, which leaves out hidden text.
     */
    public async message(): Promise<string> {
        return (await (this.locators.message ?? this.root).innerText()).trim();
    }

    /**
     * Asserts the value of the configured severity attribute on the alert root.
     *
     * @param severity - The expected attribute value, such as `'error'`.
     * @param options - How long to retry.
     * @throws If no `severityAttribute` was configured, or an assertion error if the value still
     * differs at the timeout.
     */
    public async expectSeverity(
        severity: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        if (this.severityAttribute === undefined) {
            throw new Error(
                'Alert has no severityAttribute configured, so its severity cannot be checked.',
            );
        }
        await expect(this.root).toHaveAttribute(this.severityAttribute, severity, options);
    }
}
