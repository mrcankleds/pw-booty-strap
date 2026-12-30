import type { Locator } from '@playwright/test';
import type {
    TElementLocators,
    TPartDefinition,
    TRoleDefinition,
    TRoleDefinitions,
    TRoleLocators,
} from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements, TConfigItems } from '../../base/index.ts';

/**
 * Decides whether a step counts as completed.
 *
 * @param step - The locator of the step being asked about.
 * @returns Whether the step is completed, synchronously or asynchronously.
 * @public
 */
export type TStepCompleted = (step: Locator) => boolean | Promise<boolean>;

/**
 * Configuration used to construct a stepper.
 *
 * @remarks
 * `steps` is always required. `elements` is optional.
 *
 * @public
 */
export interface IStepperConfig extends IElementsConfig {
    /**
     * The steps, by stable name. A string is the step's exact visible label: the step is the
     * list item that contains an element whose text is exactly that label. A regular expression
     * matches part of the label. A raw locator or
     * `(root) => Locator` is also accepted for anything else.
     * Required: there is no default.
     */
    readonly steps: TRoleDefinitions;
    /**
     * Overrides the steps container; defaults to the first `list` in the root.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly list?: TPartDefinition;
    /**
     * Overrides the previous-step button; defaults to `ui.words.previous`, or a button named exactly
     * `Back`.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. Optional.
     */
    readonly previous?: TRoleDefinition;
    /**
     * Overrides the next-step button; defaults to `ui.words.next`, or a button named exactly
     * `Next`.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. Optional.
     */
    readonly next?: TRoleDefinition;
    /**
     * Overrides the finish button; defaults to `ui.words.finish`, or a button named exactly
     * `Finish`.
     * A string is the exact accessible name of a `button` inside the root, and a regular
     * expression matches part of it; a raw locator or `(root) => Locator` is also accepted. Optional.
     */
    readonly finish?: TRoleDefinition;
    /**
     * Decides whether a step is completed. Defaults to "the step comes before the current step",
     * which suits a linear wizard.
     * Accepts a function from the step locator to a boolean or a promise of one. Optional.
     */
    readonly completed?: TStepCompleted;
}

/**
 * Raw locators exposed by a configured stepper: the parts below, each step as `<name>Step`, each
 * button as `<name>Button` and each extra element by name.
 *
 * @typeParam TConfig - The stepper configuration.
 * @public
 */
export type TStepperLocators<TConfig extends IStepperConfig> = Readonly<{
    /** The steps container. */
    list: Locator;
    /** Every step, in document order. */
    steps: Locator;
    /** The previous-step button. */
    previousButton: Locator;
    /** The next-step button. */
    nextButton: Locator;
    /** The finish button. */
    finishButton: Locator;
}> &
    TRoleLocators<TConfigItems<TConfig, 'steps'>, 'Step'> &
    TElementLocators<TConfigElements<TConfig>>;
