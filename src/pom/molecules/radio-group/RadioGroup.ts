import type { Locator } from '@playwright/test';
import { Radio } from '../../atoms/form/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import {
    BaseComponent,
    expectSelection,
    ItemMapBuilder,
    itemNamed,
    namesWhere,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { IRadioGroupConfig, TRadioGroupLocators } from './types.ts';

/** Builds a radio group's `radios` map. */
const ITEMS = new ItemMapBuilder<IRadioGroupConfig, 'radios', Radio, 'Radio'>({
    owner: 'RadioGroup',
    key: 'radios',
    role: 'radio',
    suffix: 'Radio',
    create: (locator) => new Radio(locator),
});

/**
 * A group of mutually exclusive radios, such as an element with `role="radiogroup"` or a
 * `fieldset` of native radios.
 *
 * @remarks
 * Radios are resolved inside `root` by accessible name: a string is matched exactly.
 * {@link RadioGroup.selectNext} and {@link RadioGroup.selectPrevious} use the keyboard, following the WAI-ARIA radio group
 * pattern, where arrow keys move focus and selection together.
 *
 * @example
 * ```ts
 * const delivery = new RadioGroup(page.getByRole('radiogroup', { name: 'Delivery' }), {
 *     radios: { standard: 'Standard', express: 'Express' },
 * });
 * await delivery.select('express');
 * await delivery.expectSelected('express');
 * ```
 *
 * @typeParam TConfig - The radio-group configuration, inferred from the constructor argument.
 * @public
 */
export class RadioGroup<TConfig extends IRadioGroupConfig> extends BaseComponent<
    TRadioGroupLocators<TConfig>
> {
    /** Semantic radios generated from the configured radio map. */
    public readonly radios: TRoleElements<TConfigItems<TConfig, 'radios'>, Radio>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured radio names, in declaration order. */
    private readonly names: readonly TConfigItemName<TConfig, 'radios'>[];

    /**
     * Creates a radio group from its container and a configuration.
     *
     * @param root - The locator for the element that contains the radios.
     * @param config - The radios and optional extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IRadioGroupConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IRadioGroupConfig, IRadioGroupConfig>,
    ) {
        const maps = ITEMS.build<TConfig>(root, config);
        super(root, maps.locators);
        this.radios = maps.items;
        this.elements = maps.elements;
        this.names = maps.names;
    }

    /**
     * Selects a radio and waits for it to be checked.
     *
     * @param name - The configured radio name.
     * @throws An assertion error if the radio does not become checked.
     */
    public async select(name: TConfigItemName<TConfig, 'radios'>): Promise<void> {
        await itemNamed('RadioGroup', this.radios, name).select();
        await itemNamed('RadioGroup', this.radios, name).expectChecked();
    }

    /**
     * Reads which configured radio is selected. Reads once and does not retry.
     *
     * @returns The name of the first checked radio, or `undefined` when none is.
     */
    public async selectedName(): Promise<TConfigItemName<TConfig, 'radios'> | undefined> {
        return (await namesWhere(this.names, async (name) => this.radios[name].isChecked()))[0];
    }

    /**
     * Asserts that exactly the given radio is checked and no other configured radio is, retrying
     * until it holds.
     *
     * @remarks
     * The group's root must be on the page. The whole group is then read together on each retry,
     * so a transition cannot pass on a combination of states that never existed at one moment.
     * A list is matched exactly too, so an empty list means that nothing is selected.
     *
     * @param names - The configured name expected to be selected, or a list of names.
     * @param options - How long to retry.
     * @throws An assertion error if the group is missing or the selection differs at the timeout.
     */
    public async expectSelected(
        names: TConfigItemName<TConfig, 'radios'> | readonly TConfigItemName<TConfig, 'radios'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                component: 'RadioGroup',
                root: this.root,
                noun: 'radios',
                state: 'checked',
                names: this.names,
                locate: (name) => this.radios[name].locator,
            },
            names,
            options,
        );
    }

    /**
     * Asserts that no configured radio is checked, retrying until it holds.
     *
     * @remarks
     * The group's root must be on the page, so a missing group fails.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the group is missing or a radio is still checked at the timeout.
     */
    public async expectNoneSelected(options?: TAssertionOptions): Promise<void> {
        await this.expectSelected([], options);
    }

    /**
     * Moves selection to the next radio with the ArrowDown key.
     *
     * @remarks
     * Presses the key on the selected radio. The browser or widget decides wrapping.
     *
     * @throws If no configured radio is selected, or an assertion error if selection does not move.
     */
    public async selectNext(): Promise<void> {
        await this.moveSelection('ArrowDown');
    }

    /**
     * Moves selection to the previous radio with the ArrowUp key. See {@link RadioGroup.selectNext}.
     *
     * @throws If no configured radio is selected, or an assertion error if selection does not move.
     */
    public async selectPrevious(): Promise<void> {
        await this.moveSelection('ArrowUp');
    }

    /**
     * Focuses the selected radio, presses the key, and waits for the radio to be unchecked.
     *
     * @param key - The arrow key to press.
     */
    private async moveSelection(key: 'ArrowDown' | 'ArrowUp'): Promise<void> {
        const current = await this.selectedName();
        if (current === undefined) {
            throw new Error('RadioGroup has no selected configured radio to move from.');
        }
        const radio = this.radios[current];
        await radio.press(key);
        await radio.expectUnchecked();
    }
}
