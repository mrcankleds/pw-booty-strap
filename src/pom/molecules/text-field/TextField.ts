import { expect, type Locator } from '@playwright/test';
import { TextInput } from '../../atoms/form/index.ts';
import { resolveDefinition } from '../../atoms/util.ts';
import { BaseComponent } from '../../base/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import {
    assertUniqueLocatorNames,
    createPartMap,
    expectExactText,
    expectPartialText,
    createExtraElements,
} from '../../base/index.ts';
import type {
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import { spacedText } from '../../../lib/text-pattern.ts';
import type {
    ITextFieldConfig,
    TTextFieldLocators,
    TTextFieldPartLocators,
    TWhenErrorConfigured,
} from './types.ts';

/** Optional structural locators a text field exposes under the same name as their config key. */
const TEXT_FIELD_PARTS = ['description', 'error'] as const;

/**
 * A form field: a labelled text input with optional hint and validation message.
 *
 * @remarks
 * `root` is the field wrapper that holds the label, input, hint and error. Label and description
 * checks use the input's accessible name and description, so they verify the wiring a screen
 * reader relies on. `locators.error` and `locators.description` are definite `Locator`s when
 * configured, and `expectError` is a compile-time error when `error` is not configured (JavaScript
 * callers still get a clear runtime error). `expectDescription` needs no `description` part.
 * Message and description checks match part of the text; each has an exact twin.
 *
 * @example
 * ```ts
 * const email = new TextField(page.getByTestId('email-field'), {
 *     error: (root) => root.getByRole('alert'),
 * });
 * await email.fill('nope');
 * await email.expectError('Enter a valid email');
 * ```
 *
 * @typeParam TConfig - The text field configuration, inferred from the constructor argument.
 * @public
 */
export class TextField<
    TConfig extends ITextFieldConfig = TUnnamedConfig<ITextFieldConfig>,
> extends BaseComponent<TTextFieldLocators<TConfig>> {
    /** The semantic input wrapper. */
    public readonly input: TextInput;
    /** The configured error locator, or `undefined`; backs the error assertions. */
    private readonly errorLocator: Locator | undefined;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a text field with the default input and no description, error or extra elements.
     *
     * @param root - The locator for the element that wraps the label, input and messages.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a text field from its wrapper and a configuration.
     *
     * @param root - The locator for the element that wraps the label, input and messages.
     * @param config - Input override, description, error and extra elements, all optional.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ITextFieldConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<ITextFieldConfig, ITextFieldConfig> = {},
    ) {
        const input = resolveDefinition(
            root,
            config.input,
            root.locator('input:not([type="hidden"]), textarea'),
        );
        const extra = createExtraElements<TConfig>(root, config);
        const parts = createPartMap(root, config, TEXT_FIELD_PARTS);
        assertUniqueLocatorNames('TextField', [
            ['input', 'input'],
            ...parts.sources,
            ...extra.sources,
        ]);

        super(root, {
            input,
            // The runtime parts are exactly the configured keys, which `TTextFieldPartLocators`
            // derives from `TConfig`; the compiler cannot relate the two for a generic `TConfig`.
            ...(parts.locators as TTextFieldPartLocators<TConfig>),
            ...extra.locators,
        });
        this.errorLocator = parts.locators.error;
        this.input = new TextInput(input);
        this.elements = extra.elements;
    }

    /**
     * Fills the input, replacing its value.
     *
     * @param value - The text to enter.
     * @param options - Playwright's options for the fill.
     */
    public async fill(value: string, options?: TActionOptions<'fill'>): Promise<void> {
        await this.input.fill(value, options);
    }

    /**
     * Clears the input.
     *
     * @param options - Playwright's options for the clear.
     */
    public async clear(options?: TActionOptions<'clear'>): Promise<void> {
        await this.input.clear(options);
    }

    /**
     * Asserts the input's whole value, retrying until it matches.
     *
     * @param value - The expected value, or a pattern.
     * @param options - How long to retry.
     */
    public async expectValue(value: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await this.input.expectValue(value, options);
    }

    /**
     * Asserts the input's whole accessible name, that is, its label.
     *
     * @param name - The expected accessible name, or a pattern.
     * @param options - How long to retry.
     */
    public async expectLabel(name: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expect(this.input.locator).toHaveAccessibleName(name, options);
    }

    /**
     * Asserts that the input's accessible description, such as hint text linked by
     * `aria-describedby`, contains some text.
     *
     * @remarks
     * For the whole description, use {@link TextField.expectExactDescription}.
     *
     * @param text - A string (substring match, ignoring extra whitespace) or a pattern.
     * @param options - How long to retry.
     */
    public async expectDescription(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect(this.input.locator).toHaveAccessibleDescription(
            typeof text === 'string' ? new RegExp(spacedText(text), 'u') : text,
            options,
        );
    }

    /**
     * Asserts the input's whole accessible description, retrying until it matches.
     *
     * @param text - The whole description (ignoring extra whitespace), or a pattern, which
     * matches anywhere in it unless it has `^` and `$`.
     * @param options - How long to retry.
     */
    public async expectExactDescription(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect(this.input.locator).toHaveAccessibleDescription(text, options);
    }

    /**
     * Asserts that the field shows an error: the error part is visible (and contains the text,
     * when given) and the input is marked `aria-invalid`.
     *
     * @remarks
     * For the whole message, use {@link TextField.expectExactError}.
     *
     * @param text - Optional text, or pattern, the message must contain.
     * @param options - How long to retry each check.
     * @throws If the `error` part is not configured (a compile-time error for typed callers), or
     * an assertion error at the timeout.
     */
    public async expectError(
        this: this & TWhenErrorConfigured<TConfig>,
        text?: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        const error = this.requireError('expectError');
        await expect(error).toBeVisible(options);
        if (text !== undefined) {
            await expectPartialText(error, text, options);
        }
        await this.input.expectInvalid(options);
    }

    /**
     * Asserts that the field shows an error with exactly this message: the error part is visible,
     * its whole text matches, and the input is marked `aria-invalid`.
     *
     * @param text - The whole message (ignoring extra whitespace), or a pattern, which matches
     * anywhere in it unless it has `^` and `$`.
     * @param options - How long to retry each check.
     * @throws If the `error` part is not configured (a compile-time error for typed callers), or
     * an assertion error at the timeout.
     */
    public async expectExactError(
        this: this & TWhenErrorConfigured<TConfig>,
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        const error = this.requireError('expectExactError');
        await expect(error).toBeVisible(options);
        await expectExactText(error, text, options);
        await this.input.expectInvalid(options);
    }

    /**
     * Asserts that the field shows no error: the field is on the page, the error part, if
     * configured, is hidden and the input is not marked `aria-invalid`.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if the field is missing or still shows an error at the timeout.
     */
    public async expectNoError(options?: TAssertionOptions): Promise<void> {
        await expect(this.root, 'TextField is not on the page').toBeAttached(options);
        const error = this.errorLocator;
        if (error !== undefined) {
            await expect(error).toBeHidden(options);
        }
        await this.input.expectValid(options);
    }

    /**
     * Asserts that the input is required, by `required` or `aria-required="true"`.
     *
     * @param options - How long to retry.
     * @throws An assertion error at the timeout.
     */
    public async expectRequired(options?: TAssertionOptions): Promise<void> {
        await this.input.expectRequired(options);
    }

    /**
     * Returns the error locator or throws a clear error when it is not configured.
     *
     * @param method - The calling method, for the message.
     * @returns The error locator.
     */
    private requireError(method: string): Locator {
        const error = this.errorLocator;
        if (error === undefined) {
            throw new Error(`TextField.${method}() needs the \`error\` part; configure it.`);
        }
        return error;
    }
}
