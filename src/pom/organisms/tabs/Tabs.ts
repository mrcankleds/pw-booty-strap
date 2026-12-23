import { expect, type Locator } from '@playwright/test';
import { Element } from '../../atoms/Element.ts';
import { Tab } from '../../atoms/item/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import { resolveDefinition } from '../../atoms/util.ts';
import {
    BaseComponent,
    byId,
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
import type { ITabsConfig, TTabsLocators } from './types.ts';

/** Builds a tab component's `tabs` map; the name `list` is reserved for the tab list. */
const ITEMS = new ItemMapBuilder<ITabsConfig, 'tabs', Tab, 'Tab'>({
    owner: 'Tabs',
    key: 'tabs',
    role: 'tab',
    suffix: 'Tab',
    create: (locator) => new Tab(locator),
    reserved: { list: 'the tab list (use the `tabList` option)' },
});

/**
 * A tab list with its panels, following the WAI-ARIA tabs pattern.
 *
 * @remarks
 * `root` must contain both the `tablist` and its `tabpanel` elements. Tabs are resolved from the
 * tab list by exact accessible name. When a panel holds tabs of its own, set `panel` (and
 * `tabList`) so that each matches one element. Use {@link Tabs.select} for automatic and manual activation
 * alike; {@link Tabs.selectNext} and {@link Tabs.selectPrevious} use the keyboard and expect
 * automatic activation (selection follows focus).
 *
 * @example
 * ```ts
 * const tabs = new Tabs(page.getByTestId('settings'), {
 *     tabs: { profile: 'Profile', billing: 'Billing' },
 * });
 * await tabs.select('billing');
 * await tabs.expectSelected('billing');
 * await tabs.expectPanelText('Payment methods');
 * ```
 *
 * @typeParam TConfig - The tabs configuration, inferred from the constructor argument.
 * @public
 */
export class Tabs<TConfig extends ITabsConfig> extends BaseComponent<TTabsLocators<TConfig>> {
    /** The tab list element. */
    public readonly tabList: Element;
    /** The visible tab panel. */
    public readonly activePanel: Element;
    /** Semantic tabs generated from the configured tab map. */
    public readonly tabs: TRoleElements<TConfigItems<TConfig, 'tabs'>, Tab>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured tab names, in declaration order. */
    private readonly names: readonly TConfigItemName<TConfig, 'tabs'>[];

    /**
     * Creates a tab component from its container and a tab configuration.
     *
     * @param root - The locator for the element that contains the tab list and its panels.
     * @param config - The tabs, optional tab-list and panel overrides and optional extra elements.
     * @throws If a tab name is reserved, or two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ITabsConfig>);
    public constructor(root: Locator, config: TInferableConfig<ITabsConfig, ITabsConfig>) {
        const tabList = resolveDefinition(root, config.tabList, root.getByRole('tablist'));
        const activePanel = resolveDefinition(root, config.panel, root.getByRole('tabpanel'));
        const maps = ITEMS.build<TConfig>(root, config, {
            scope: tabList,
            extra: [
                ['tabList', 'tabList'],
                ['activePanel', 'activePanel'],
            ],
        });
        super(root, { tabList, activePanel, ...maps.locators });
        this.tabList = new Element(tabList);
        this.activePanel = new Element(activePanel);
        this.tabs = maps.items;
        this.elements = maps.elements;
        this.names = maps.names;
    }

    /**
     * Clicks a tab and waits for it to be selected.
     *
     * @remarks
     * Works for automatic and manual activation, as a click activates in both.
     *
     * @param name - The configured tab name.
     */
    public async select(name: TConfigItemName<TConfig, 'tabs'>): Promise<void> {
        await itemNamed('Tabs', this.tabs, name).select();
    }

    /**
     * Reports whether a tab is currently selected. Reads once and does not retry.
     *
     * @param name - The configured tab name.
     * @returns `true` when the tab's `aria-selected` is `"true"`.
     */
    public async isSelected(name: TConfigItemName<TConfig, 'tabs'>): Promise<boolean> {
        return await itemNamed('Tabs', this.tabs, name).isSelected();
    }

    /**
     * Reads which configured tab is currently selected. Reads once and does not retry.
     *
     * @returns The configured name of the first selected tab, or `undefined` when none is.
     */
    public async selectedName(): Promise<TConfigItemName<TConfig, 'tabs'> | undefined> {
        return (await namesWhere(this.names, async (name) => await this.isSelected(name)))[0];
    }

    /**
     * Asserts that exactly this tab is selected and no other configured tab is, retrying until it
     * holds.
     *
     * @remarks
     * The whole group is read together on each retry, so a transition cannot pass on a combination
     * of states that never existed at one moment. The tab component must be on the page, so an empty
     * list passes only when no configured tab is selected.
     *
     * @param names - The configured tab name expected to be selected, or a list of them.
     * @param options - How long to retry.
     * @throws An assertion error if the tabs are missing or the selection differs at the timeout.
     */
    public async expectSelected(
        names: TConfigItemName<TConfig, 'tabs'> | readonly TConfigItemName<TConfig, 'tabs'>[],
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectSelection(
            {
                component: 'Tabs',
                root: this.root,
                noun: 'tabs',
                state: 'selected',
                names: this.names,
                locate: (name) => this.tabs[name].locator,
            },
            names,
            options,
        );
    }

    /**
     * Asserts that a tab is disabled, retrying until it is or the timeout passes.
     *
     * @param name - The configured tab name.
     * @param options - How long to retry.
     * @throws An assertion error if the tab is still enabled at the timeout.
     */
    public async expectDisabled(
        name: TConfigItemName<TConfig, 'tabs'>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await itemNamed('Tabs', this.tabs, name).expectDisabled(options);
    }

    /**
     * Asserts that the visible tab panel contains the text, retrying until it does.
     *
     * @remarks
     * For the panel's whole text, use {@link Tabs.expectExactPanelText}.
     *
     * @param text - The text, or pattern, the panel is expected to contain.
     * @param options - How long to retry.
     * @throws An assertion error if the text is still missing at the timeout.
     */
    public async expectPanelText(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.activePanel.expectText(text, options);
    }

    /**
     * Asserts the whole text of the visible tab panel, retrying until it matches.
     *
     * @param text - The panel's whole text (ignoring extra whitespace), or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the text still differs at the timeout.
     */
    public async expectExactPanelText(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.activePanel.expectExactText(text, options);
    }

    /**
     * Returns the panel a tab controls, found through the tab's `aria-controls`.
     *
     * @remarks
     * Unlike {@link Tabs.activePanel}, this finds a panel even when it is hidden.
     *
     * @param name - The configured tab name.
     * @returns The panel element.
     * @throws If the tab has no `aria-controls` attribute.
     */
    public async panel(name: TConfigItemName<TConfig, 'tabs'>): Promise<Element> {
        const tab = itemNamed('Tabs', this.tabs, name);
        const id = await tab.locator.getAttribute('aria-controls');
        if (id === null || id === '') {
            throw new Error(`Tab "${name}" has no aria-controls attribute.`);
        }
        return new Element(byId(this.root, id));
    }

    /**
     * Moves selection to the next tab with the keyboard (automatic activation).
     *
     * @remarks
     * Focuses the selected tab and presses ArrowRight, or ArrowDown when the tab list has
     * `aria-orientation="vertical"`. The app decides wrapping. With manual activation, selection
     * does not follow focus, so call {@link Tabs.select} instead.
     *
     * @throws If no configured tab is selected, or an assertion error if selection does not move.
     */
    public async selectNext(): Promise<void> {
        await this.moveSelection('Right');
    }

    /**
     * Moves selection to the previous tab with the keyboard (automatic activation).
     *
     * @remarks
     * Presses ArrowLeft, or ArrowUp when the tab list is vertical. See {@link Tabs.selectNext}.
     *
     * @throws If no configured tab is selected, or an assertion error if selection does not move.
     */
    public async selectPrevious(): Promise<void> {
        await this.moveSelection('Left');
    }

    /**
     * Focuses the selected tab, presses the arrow key for the orientation, and waits for the
     * selection to leave that tab.
     *
     * @param direction - `'Right'` for next, `'Left'` for previous.
     */
    private async moveSelection(direction: 'Left' | 'Right'): Promise<void> {
        const current = await this.selectedName();
        if (current === undefined) {
            throw new Error('Tabs has no selected configured tab to move from.');
        }
        const vertical =
            (await this.locators.tabList.getAttribute('aria-orientation')) === 'vertical';
        const key = vertical
            ? direction === 'Right'
                ? 'ArrowDown'
                : 'ArrowUp'
            : `Arrow${direction}`;
        const tab = this.tabs[current];
        await tab.locator.focus();
        await tab.press(key);
        await expect(tab.locator).not.toHaveAttribute('aria-selected', 'true');
    }
}
