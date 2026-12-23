import type { Locator } from '@playwright/test';
import { Checkbox } from '../../atoms/form/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import {
    assertConfigured,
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
import type { ICheckboxGroupConfig, TCheckboxGroupLocators } from './types.ts';

/** Builds a checkbox group's `checkboxes` map. */
const ITEMS = new ItemMapBuilder<ICheckboxGroupConfig, 'checkboxes', Checkbox, 'Checkbox'>({
    owner: 'CheckboxGroup',
    key: 'checkboxes',
    role: 'checkbox',
    suffix: 'Checkbox',
    create: (locator) => new Checkbox(locator),
});

/**
 * A group of related checkboxes, such as a `fieldset` or an element with `role="group"`.
 *
 * @remarks
 * Checkboxes are resolved inside `root` by accessible name: a string is matched exactly. Use
 * {@link CheckboxGroup.setChecked} to reach an exact state and
 * {@link CheckboxGroup.expectChecked} to assert one.
 *
 * @example
 * ```ts
 * const toppings = new CheckboxGroup(page.getByRole('group', { name: 'Toppings' }), {
 *     checkboxes: { cheese: 'Cheese', olives: 'Olives' },
 * });
 * await toppings.check('cheese');
 * await toppings.expectChecked(['cheese']);
 * ```
 *
 * @typeParam TConfig - The checkbox-group configuration, inferred from the constructor argument.
 * @public
 */
export class CheckboxGroup<TConfig extends ICheckboxGroupConfig> extends BaseComponent<
    TCheckboxGroupLocators<TConfig>
> {
    /** Semantic checkboxes generated from the configured checkbox map. */
    public readonly checkboxes: TRoleElements<TConfigItems<TConfig, 'checkboxes'>, Checkbox>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured checkbox names, in declaration order. */
    private readonly names: readonly TConfigItemName<TConfig, 'checkboxes'>[];

    /**
     * Creates a checkbox group from its container and a configuration.
     *
     * @param root - The locator for the element that contains the checkboxes.
     * @param config - The checkboxes and optional extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ICheckboxGroupConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<ICheckboxGroupConfig, ICheckboxGroupConfig>,
    ) {
        const maps = ITEMS.build<TConfig>(root, config);
        super(root, maps.locators);
        this.checkboxes = maps.items;
        this.elements = maps.elements;
        this.names = maps.names;
    }

    /**
     * Checks the named checkboxes, in order. Already-checked boxes are left as they are.
     *
     * @param names - The configured checkbox names.
     */
    public async check(...names: readonly TConfigItemName<TConfig, 'checkboxes'>[]): Promise<void> {
        for (const name of names) {
            await itemNamed('CheckboxGroup', this.checkboxes, name).setChecked(true);
        }
    }

    /**
     * Unchecks the named checkboxes, in order. Already-unchecked boxes are left as they are.
     *
     * @param names - The configured checkbox names.
     */
    public async uncheck(
        ...names: readonly TConfigItemName<TConfig, 'checkboxes'>[]
    ): Promise<void> {
        for (const name of names) {
            await itemNamed('CheckboxGroup', this.checkboxes, name).setChecked(false);
        }
    }

    /**
     * Makes exactly the named checkboxes checked and every other configured checkbox unchecked.
     *
     * @param names - The configured names that should end up checked.
     * @throws `Error` If a name is not configured, before any checkbox is changed.
     */
    public async setChecked(
        names: readonly TConfigItemName<TConfig, 'checkboxes'>[],
    ): Promise<void> {
        assertConfigured('CheckboxGroup', this.checkboxes, names);
        for (const name of this.names) {
            await this.checkboxes[name].setChecked(names.includes(name));
        }
    }

    /**
     * Reads which configured checkboxes are checked. Reads once and does not retry.
     *
     * @returns The checked names, in declaration order.
     */
    public async checkedNames(): Promise<TConfigItemName<TConfig, 'checkboxes'>[]> {
        return await namesWhere(this.names, async (name) => this.checkboxes[name].isChecked());
    }

    /**
     * Asserts that exactly the named checkboxes are checked and every other configured checkbox
     * is not, retrying until it holds.
     *
     * @remarks
     * The group's root must be on the page, so an empty list passes only for a group with nothing
     * checked. The whole group is then read together on each retry, so a transition cannot pass on
     * a combination of states that never existed at one moment. To check one box whatever the
     * others are, use `checkboxes.<name>.expectChecked()`.
     *
     * @param names - A configured name, or several in any order, expected to be checked.
     * @param options - How long to retry.
     * @throws An assertion error if the group is missing or the state differs at the timeout.
     */
    public async expectChecked(
        names:
            | TConfigItemName<TConfig, 'checkboxes'>
            | readonly TConfigItemName<TConfig, 'checkboxes'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                component: 'CheckboxGroup',
                root: this.root,
                noun: 'checkboxes',
                state: 'checked',
                names: this.names,
                locate: (name) => this.checkboxes[name].locator,
            },
            names,
            options,
        );
    }
}
