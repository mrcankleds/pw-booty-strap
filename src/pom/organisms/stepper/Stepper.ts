import { expect, type Locator } from '@playwright/test';
import type { Button } from '../../atoms/button/index.ts';
import { createButton } from '../../atoms/button/index.ts';
import { Element } from '../../atoms/Element.ts';
import type {
    TElementDefinition,
    TElementInstances,
    TRoleDefinition,
    TRoleElements,
} from '../../atoms/types.ts';
import {
    appearsWithin,
    createRoleMap,
    INNER_CONTROL_GRACE_MS,
    isAccessibleName,
    resolveDefinition,
} from '../../atoms/util.ts';
import { uiWord } from '../../../lib/settings/index.ts';
import { BaseComponent, itemNamed } from '../../base/index.ts';
import type {
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import {
    assertUniqueLocatorNames,
    createExtraElements,
    namedSources,
    namesWhere,
    positionWhere,
} from '../../base/index.ts';
import type { IStepperConfig, TStepCompleted, TStepperLocators } from './types.ts';

/** The default accessible name of the previous-step button. */
const DEFAULT_PREVIOUS_NAME = 'Back';

/** The default accessible name of the next-step button. */
const DEFAULT_NEXT_NAME = 'Next';

/** The default accessible name of the finish button. */
const DEFAULT_FINISH_NAME = 'Finish';

/** Matches a step, or an element inside it, marked as the current step. */
const CURRENT_MARKER = 'xpath=self::*[@aria-current="step"] | descendant::*[@aria-current="step"]';

/**
 * A multi-step wizard or progress indicator.
 *
 * @remarks
 * There is no WAI-ARIA pattern for steppers, so this follows common markup: the steps are the
 * items of a list, the current step (or an element inside it) has `aria-current="step"`, and
 * Back, Next and Finish buttons move between them. A named step given as a string is the list
 * item that contains an element with exactly that visible label, looked up in `list` when that is
 * configured and in the root otherwise. Steps are numbered by their
 * position among all list items, so unnamed steps still count.
 *
 * @example
 * ```ts
 * const stepper = new Stepper(page.getByTestId('checkout'), {
 *     steps: { account: 'Account', shipping: 'Shipping', payment: 'Payment' },
 * });
 * await stepper.expectCurrent('account');
 * await stepper.next();
 * await stepper.expectCurrent('shipping');
 * await stepper.expectCompleted('account');
 * ```
 *
 * @public
 */
export class Stepper<TConfig extends IStepperConfig> extends BaseComponent<
    TStepperLocators<TConfig>
> {
    /** The previous-step button. */
    public readonly previousButton: Button;
    /** The next-step button. */
    public readonly nextButton: Button;
    /** The finish button. */
    public readonly finishButton: Button;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** Every step, in document order. */
    private readonly allSteps: Locator;
    /** The configured named steps. */
    private readonly stepElements: TRoleElements<TConfigItems<TConfig, 'steps'>, Element>;
    /** Decides whether a step is completed. */
    private readonly completed: TStepCompleted;

    /**
     * Creates a stepper from its container and a configuration.
     *
     * @param root - The locator for the stepper's outermost element.
     * @param config - The named steps, optional control overrides and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IStepperConfig>);
    public constructor(root: Locator, config: TInferableConfig<IStepperConfig, IStepperConfig>) {
        const list = resolveDefinition(root, config.list, root.getByRole('list').first());
        const allSteps = list.getByRole('listitem');
        const previous = createButton(
            root,
            config.previous ?? uiWord('previous', DEFAULT_PREVIOUS_NAME),
        );
        const next = createButton(root, config.next ?? uiWord('next', DEFAULT_NEXT_NAME));
        const finish = createButton(root, config.finish ?? uiWord('finish', DEFAULT_FINISH_NAME));
        const stepMap = createRoleMap<TConfigItems<TConfig, 'steps'>, Element, 'Step'>(
            root,
            // `Object.fromEntries` loses the key type; the keys are exactly the configured names.
            labelledSteps(
                config.steps,
                config.list === undefined ? undefined : list,
            ) as TConfigItems<TConfig, 'steps'>,
            { role: 'listitem', suffix: 'Step', create: (locator) => new Element(locator) },
        );
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Stepper', [
            ['list', 'list'],
            ['steps', 'steps'],
            ['previousButton', 'previous'],
            ['nextButton', 'next'],
            ['finishButton', 'finish'],
            ...namedSources('steps', config.steps, 'Step'),
            ...extra.sources,
        ]);

        super(root, {
            list,
            steps: allSteps,
            previousButton: previous.locator,
            nextButton: next.locator,
            finishButton: finish.locator,
            ...stepMap.locators,
            ...extra.locators,
        });
        this.previousButton = previous;
        this.nextButton = next;
        this.finishButton = finish;
        this.elements = extra.elements;
        this.allSteps = allSteps;
        this.stepElements = stepMap.elements;
        this.completed = config.completed ?? (async (step) => this.precedesCurrent(step));
    }

    /**
     * Returns a configured step, whether or not it is the current one.
     *
     * @param name - The configured step name.
     * @returns The step element.
     */
    public step(name: TConfigItemName<TConfig, 'steps'>): Element {
        return itemNamed('Stepper', this.stepElements, name);
    }

    /**
     * Reads which configured step is current. Reads once and does not retry.
     *
     * @returns The configured name of the first named step marked `aria-current="step"`, or
     * `undefined` when none is.
     */
    public async currentStep(): Promise<TConfigItemName<TConfig, 'steps'> | undefined> {
        const current = await namesWhere(
            this.stepNames(),
            async (name) => (await this.marker(this.stepElements[name].locator).count()) > 0,
        );
        return current[0];
    }

    /**
     * Asserts that a named step is the current one, retrying until it is.
     *
     * @param name - The configured step name.
     * @param options - How long to retry.
     * @throws An assertion error if the step is not marked current at the timeout.
     */
    public async expectCurrent(
        name: TConfigItemName<TConfig, 'steps'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expect(
            this.marker(itemNamed('Stepper', this.stepElements, name).locator),
        ).toHaveCount(1, options);
    }

    /**
     * Clicks the next button. When a step is marked current, waits for the mark to move.
     *
     * @param options - Playwright's click options. With `trial`, nothing is waited for.
     * @throws A Playwright `TimeoutError` if the button is missing or disabled, or an assertion
     * error if the current step does not change, for example because it is invalid. When that is
     * what the test wants, click `nextButton` itself.
     */
    public async next(options?: TActionOptions<'click'>): Promise<void> {
        await this.move(this.nextButton, options);
    }

    /**
     * Clicks the previous (Back) button and waits in the same way as {@link Stepper.next}.
     *
     * @param options - Playwright's click options.
     * @throws A Playwright `TimeoutError` if the button is missing or disabled, or an assertion
     * error if the current step does not change.
     */
    public async previous(options?: TActionOptions<'click'>): Promise<void> {
        await this.move(this.previousButton, options);
    }

    /**
     * Clicks the finish button, normally shown on the last step.
     *
     * @param options - Playwright's click options.
     * @throws A Playwright `TimeoutError` if the button is missing or disabled.
     */
    public async finish(options?: TActionOptions<'click'>): Promise<void> {
        await this.finishButton.click(options);
    }

    /**
     * Jumps to a named step by clicking it.
     *
     * @remarks
     * The step's link or button is clicked when it contains one, otherwise the step itself. The
     * step is awaited first, and a step with no link or button yet is given a short grace period
     * (a quarter of a second) in case the control renders a moment later, so a step that really
     * has none costs that long. The click itself is made once and never retried. A
     * stepper whose steps are not interactive cannot be navigated this way: the click does
     * nothing, so a following {@link Stepper.expectCurrent} fails, and a disabled or hidden step
     * throws a Playwright `TimeoutError`. Use {@link Stepper.next} instead.
     *
     * @param name - The configured step name.
     * @throws A Playwright `TimeoutError` if the step cannot be clicked.
     */
    public async goTo(name: TConfigItemName<TConfig, 'steps'>): Promise<void> {
        const step = itemNamed('Stepper', this.stepElements, name).locator;
        const inner = step.getByRole('link').or(step.getByRole('button')).first();
        await step.waitFor({ state: 'attached' });
        await ((await appearsWithin(inner, INNER_CONTROL_GRACE_MS)) ? inner : step).click();
    }

    /**
     * Asserts the total number of steps, named or not, retrying until it matches.
     *
     * @param count - The expected number of steps.
     * @param options - How long to retry each check.
     * @throws An assertion error if the stepper is not on the page, or the count still differs, at
     * the timeout.
     */
    public async expectStepCount(count: number, options?: TAssertionOptions): Promise<void> {
        await this.expectOnPage(options);
        await expect(this.allSteps).toHaveCount(count, options);
    }

    /**
     * Reports whether a named step is completed. Reads once and does not retry.
     *
     * @remarks
     * Uses the `completed` option, which by default treats every step before the current one as
     * completed (and none when no step is current).
     *
     * @param name - The configured step name.
     * @returns Whether the step is completed.
     * @throws If the step does not exist, or whatever the `completed` option throws.
     */
    public async isCompleted(name: TConfigItemName<TConfig, 'steps'>): Promise<boolean> {
        return await this.completed(itemNamed('Stepper', this.stepElements, name).locator);
    }

    /**
     * Asserts that a named step is completed, retrying until it is.
     *
     * @param name - The configured step name.
     * @param options - How long to retry each check.
     * @throws An assertion error if the stepper is not on the page, or the step is still not
     * completed, at the timeout.
     */
    public async expectCompleted(
        name: TConfigItemName<TConfig, 'steps'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        // A `completed` option that checks for the absence of something would pass without this.
        await this.expectOnPage(options);
        await expect
            .poll(async () => await this.isCompleted(name), {
                ...options,
                message: `Stepper step "${name}" is not completed.`,
            })
            .toBe(true);
    }

    /**
     * Clicks a step button and, if a step was marked current, waits for another state.
     *
     * @param button - The previous or next button.
     * @param options - Playwright's click options.
     */
    private async move(button: Button, options?: TActionOptions<'click'>): Promise<void> {
        const before = await this.currentPosition();
        await button.click(options);
        if (before !== -1 && options?.trial !== true) {
            const name = button === this.nextButton ? 'nextButton' : 'previousButton';
            await expect
                .poll(async () => await this.settledPosition(), {
                    message: `The current step did not change. If the test expects that, click \`${name}\` itself: \`${name}.click()\`.`,
                })
                .not.toBe(before);
        }
    }

    /**
     * Finds the current step among all steps.
     *
     * @returns Its 0-based position, or -1 when no step is marked current.
     */
    private async currentPosition(): Promise<number> {
        const position = await positionWhere(
            this.allSteps,
            async (step) => (await this.marker(step).count()) > 0,
        );
        return position ?? -1;
    }

    /**
     * Finds the current step after a click. A page that checks the step first can take the mark away
     * for a moment and put it back on the same step, so a missing mark is given time to return.
     * After the last step it stays away.
     *
     * @returns Its 0-based position, or -1 when no step is marked current.
     */
    private async settledPosition(): Promise<number> {
        const position = await this.currentPosition();
        if (position !== -1) {
            return position;
        }
        const mark = this.marker(this.allSteps).first();
        return (await appearsWithin(mark, INNER_CONTROL_GRACE_MS))
            ? await this.currentPosition()
            : -1;
    }

    /**
     * Requires the stepper to be on the page.
     *
     * @param options - How long to retry.
     */
    private async expectOnPage(options?: TAssertionOptions): Promise<void> {
        await expect(this.root, 'Stepper is not on the page').toBeAttached(options);
    }

    /**
     * Lists the configured step names.
     *
     * @returns The names, in declaration order.
     */
    private stepNames(): TConfigItemName<TConfig, 'steps'>[] {
        // `Object.keys` loses the key type; the keys are exactly the configured step names.
        return Object.keys(this.stepElements) as TConfigItemName<TConfig, 'steps'>[];
    }

    /**
     * Finds the current-step marker on, or inside, a step.
     *
     * @param step - The step locator.
     * @returns The locator that matches when the step is current.
     */
    private marker(step: Locator): Locator {
        return step.locator(CURRENT_MARKER);
    }

    /**
     * The default completion rule: the step comes before the current step among all steps.
     *
     * @param step - The step locator.
     * @returns `true` when a current step exists and this step precedes it.
     */
    private async precedesCurrent(step: Locator): Promise<boolean> {
        const current = await this.currentPosition();
        if (current === -1) {
            return false;
        }
        const handle = await step.elementHandle();
        try {
            const own = await this.allSteps.evaluateAll(
                (elements, target) => elements.findIndex((candidate) => candidate === target),
                handle,
            );
            return own !== -1 && own < current;
        } finally {
            await handle.dispose();
        }
    }
}

/**
 * Turns step labels into resolvers for the list item containing exactly that text.
 *
 * @param steps - The configured step definitions.
 * @param list - The configured steps container, searched instead of the root.
 * @returns The same names mapped to element definitions.
 */
function labelledSteps(
    steps: Readonly<Record<string, TRoleDefinition>>,
    list: Locator | undefined,
): Record<string, TElementDefinition> {
    return Object.fromEntries(
        Object.entries(steps).map(([name, definition]): [string, TElementDefinition] => [
            name,
            isAccessibleName(definition)
                ? (scope) =>
                      (list ?? scope)
                          .getByRole('listitem')
                          .filter({ has: scope.page().getByText(definition, { exact: true }) })
                : definition,
        ]),
    );
}
