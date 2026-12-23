import type { Locator } from '@playwright/test';
import type { TElementDefinition, TElementLocators } from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements } from '../../base/index.ts';

/**
 * Configuration used to construct a text field.
 *
 * @remarks
 * Every property is optional, so `new TextField(root)` works.
 *
 * @public
 */
export interface ITextFieldConfig extends IElementsConfig {
    /**
     * The `input` or `textarea`, as a raw locator or a resolver that receives `root`.
     *
     * @remarks
     * Defaults to `root.locator('input:not([type="hidden"]), textarea')`.
     * Optional: when omitted, the default applies.
     */
    readonly input?: TElementDefinition;
    /**
     * The hint or help text of the field, when it has one.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional, with no default: when
     * omitted, `locators.description` is absent; `expectDescription` still works.
     */
    readonly description?: TElementDefinition;
    /**
     * The validation message of the field, when it has one.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional, with no default: when
     * omitted, `expectError` is unavailable and `expectNoError` checks only `aria-invalid`.
     */
    readonly error?: TElementDefinition;
}

/** The structural parts a text field can expose as locators, named after their config keys. */
export type TTextFieldPartKey = 'description' | 'error';

/**
 * The structural locators a text field exposes, derived from its configuration.
 *
 * @remarks
 * A part whose config key is required (as inferred from a literal config) is a definite
 * `Locator`; a part that is declared optional stays optional; a part that is not in the config
 * type is absent. Everything else about the config is ignored here.
 *
 * @typeParam TConfig - The text field configuration.
 * @public
 */
export type TTextFieldPartLocators<TConfig> = {
    readonly [
        TKey in TTextFieldPartKey as TConfig extends Readonly<Record<TKey, unknown>> ? TKey : never
    ]: Locator;
} & {
    readonly [
        TKey in TTextFieldPartKey as TConfig extends Readonly<Record<TKey, unknown>>
            ? never
            : TKey extends keyof TConfig
              ? TKey
              : never
    ]?: Locator;
};

/**
 * Raw locators exposed by a configured text field.
 *
 * @typeParam TConfig - The text field configuration.
 * @public
 */
export type TTextFieldLocators<TConfig extends ITextFieldConfig> = Readonly<{
    /** The input or textarea. */
    input: Locator;
}> &
    TTextFieldPartLocators<TConfig> &
    TElementLocators<TConfigElements<TConfig>>;

/**
 * The `this` type that makes a text field method available only when the `error` part is
 * guaranteed by the configuration: `unknown` (no constraint) when it is required, `never`
 * (uncallable) otherwise.
 *
 * @remarks
 * An empty `{}` config is inferred as the wide {@link ITextFieldConfig}, whose `error` is only
 * optional, so it is treated as not configured.
 *
 * @typeParam TConfig - The text field configuration.
 * @public
 */
export type TWhenErrorConfigured<TConfig> =
    TConfig extends Readonly<Record<'error', unknown>> ? unknown : never;
