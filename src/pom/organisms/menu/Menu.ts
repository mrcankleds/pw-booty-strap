import { expect, type Locator } from '@playwright/test';
import { DisclosureButton } from '../../atoms/button/index.ts';
import { MenuItem } from '../../atoms/item/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import {
    createRoleMap,
    resolveDefinition,
    resolveRoleDefinition,
    EXPANDED_ATTRIBUTE,
} from '../../atoms/util.ts';
import {
    assertUniqueLocatorNames,
    createExtraElements,
    ExpandableComponent,
    itemNamed,
    namedSources,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { IMenuConfig, TMenuLocators } from './types.ts';

/**
 * The names of the checkbox and radio items.
 *
 * @typeParam TConfig - The menu configuration.
 * @public
 */
export type TMenuCheckableName<TConfig> =
    | TConfigItemName<TConfig, 'checkItems'>
    | TConfigItemName<TConfig, 'radioItems'>;

/**
 * The names of every item: plain, checkbox and radio.
 *
 * @typeParam TConfig - The menu configuration.
 * @public
 */
export type TMenuItemName<TConfig> = TConfigItemName<TConfig> | TMenuCheckableName<TConfig>;

/**
 * Every configured item by name.
 *
 * @typeParam TConfig - The menu configuration.
 * @public
 */
export type TMenuItems<TConfig> = TRoleElements<TConfigItems<TConfig>, MenuItem> &
    TRoleElements<TConfigItems<TConfig, 'checkItems'>, MenuItem> &
    TRoleElements<TConfigItems<TConfig, 'radioItems'>, MenuItem>;

/** Matches any item role the menu pattern allows inside a popup. */
const ANY_ITEM_SELECTOR = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]';

/**
 * A menu button with its popup menu and generated, typed items.
 *
 * @remarks
 * Popups are usually portalled, so the popup defaults to `root.page().getByRole('menu')` rather
 * than something inside `root`. Items and extra elements are resolved inside the popup. The popup
 * is found by role at call time, so it need not exist while the menu is closed.
 *
 * @example
 * ```ts
 * const menu = new Menu(page.getByRole('toolbar'), {
 *     trigger: 'Actions',
 *     items: { edit: 'Edit', remove: 'Delete' },
 *     checkItems: { wrap: 'Word wrap' },
 * });
 * await menu.select('edit');
 * await menu.toggleItem('wrap');
 * await menu.expectChecked('wrap');
 * ```
 *
 * @public
 */
export class Menu<TConfig extends IMenuConfig> extends ExpandableComponent<TMenuLocators<TConfig>> {
    /** The menu button, as a disclosure button. */
    public readonly trigger: DisclosureButton;
    /** Every configured item (plain, checkbox and radio) by name. */
    public readonly items: TMenuItems<TConfig>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** Names of plain `menuitem` entries, which close the menu when activated. */
    private readonly actionNames: ReadonlySet<string>;

    /**
     * Creates a menu from the region containing its button and a concise configuration.
     *
     * @param root - The region that contains the menu button.
     * @param config - The button, optional popup override, items and extra elements.
     * @throws If a locator name is defined more than once.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IMenuConfig>);
    public constructor(root: Locator, config: TInferableConfig<IMenuConfig, IMenuConfig>) {
        const trigger = new DisclosureButton(resolveRoleDefinition(root, 'button', config.trigger));
        const menu = resolveDefinition(root, config.menu, root.page().getByRole('menu'));
        const options = {
            suffix: 'Item' as const,
            create: (locator: Locator) => new MenuItem(locator),
        };
        const actions = createRoleMap<TConfigItems<TConfig>, MenuItem, 'Item'>(
            menu,
            config.items as TConfigItems<TConfig> | undefined,
            { ...options, role: 'menuitem' },
        );
        const checks = createRoleMap<TConfigItems<TConfig, 'checkItems'>, MenuItem, 'Item'>(
            menu,
            config.checkItems as TConfigItems<TConfig, 'checkItems'> | undefined,
            { ...options, role: 'menuitemcheckbox' },
        );
        const radios = createRoleMap<TConfigItems<TConfig, 'radioItems'>, MenuItem, 'Item'>(
            menu,
            config.radioItems as TConfigItems<TConfig, 'radioItems'> | undefined,
            { ...options, role: 'menuitemradio' },
        );
        const extra = createExtraElements<TConfig>(menu, config);
        assertUniqueLocatorNames('Menu', [
            ['triggerButton', 'trigger'],
            ['menu', 'menu'],
            ...namedSources('items', config.items, 'Item'),
            ...namedSources('checkItems', config.checkItems, 'Item'),
            ...namedSources('radioItems', config.radioItems, 'Item'),
            ...extra.sources,
        ]);
        const locators: TMenuLocators<TConfig> = {
            triggerButton: trigger.locator,
            menu,
            ...actions.locators,
            ...checks.locators,
            ...radios.locators,
            ...extra.locators,
        };

        super(root, locators);
        this.trigger = trigger;
        this.items = { ...actions.elements, ...checks.elements, ...radios.elements };
        this.elements = extra.elements;
        this.actionNames = new Set(Object.keys(config.items ?? {}));
    }

    /**
     * The menu button, whose `aria-expanded` is the open state.
     *
     * @returns The button locator.
     */
    protected override get control(): Locator {
        return this.trigger.locator;
    }

    /**
     * The popup locator.
     *
     * @returns The locator for the menu popup.
     */
    protected override get popup(): Locator {
        return this.locators.menu;
    }

    /**
     * Closes the menu with Escape and asserts that focus returned to the button.
     *
     * @remarks
     * Does nothing if the menu is already closed.
     *
     * @throws An assertion error if the popup stays visible or the button is not focused.
     */
    public override async close(): Promise<void> {
        if (!(await this.isOpen())) {
            return;
        }
        await super.close();
        await expect(this.trigger.locator).toBeFocused();
    }

    /**
     * Opens the menu from the keyboard: focuses the button, presses ArrowDown and asserts that
     * the first item has focus.
     *
     * @throws An assertion error if the popup does not appear or its first item is not focused.
     */
    public async openWithKeyboard(): Promise<void> {
        await this.trigger.locator.focus();
        await this.trigger.press('ArrowDown');
        await this.expectOpen();
        await expect(this.popup.locator(ANY_ITEM_SELECTOR).first()).toBeFocused();
    }

    /**
     * Opens the menu if needed and activates an item.
     *
     * @remarks
     * A plain `items` entry is expected to close the menu, so this waits for it to close. Checkbox
     * and radio items often keep the menu open, so for those this only clicks and does not wait
     * for the menu to close; assert with {@link Menu.expectClosed} when your menu closes.
     *
     * @param name - The configured item name.
     * @throws A Playwright `TimeoutError` if the item is not actionable, or an assertion error if
     * a plain item does not close the menu.
     */
    public async select(name: TMenuItemName<TConfig>): Promise<void> {
        await this.open();
        await this.item(name).select();
        if (this.actionNames.has(name)) {
            await this.expectClosed();
        }
    }

    /**
     * Opens the menu if needed and clicks a checkbox item, flipping its state.
     *
     * @remarks
     * Does not wait for the menu to close, because checkbox items conventionally keep it open.
     *
     * @param name - The configured `checkItems` name.
     * @throws A Playwright `TimeoutError` if the item is not actionable in time.
     */
    public async toggleItem(name: TConfigItemName<TConfig, 'checkItems'>): Promise<void> {
        await this.open();
        await this.item(name).select();
    }

    /**
     * Asserts that a checkbox or radio item is checked, retrying until it is.
     *
     * @remarks
     * Items only exist while the menu is open, and an assertion never opens it: call
     * {@link Menu.open} first.
     *
     * @param name - The configured `checkItems` or `radioItems` name.
     * @param options - How long to retry each check.
     * @throws An assertion error if the menu is not open, or `aria-checked` is still not `"true"`
     * at the timeout.
     */
    public async expectChecked(
        name: TMenuCheckableName<TConfig>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.expectItemsShown(options);
        await expect(this.item(name).locator).toHaveAttribute('aria-checked', 'true', options);
    }

    /**
     * Asserts that a checkbox or radio item is unchecked, retrying until it is.
     *
     * @remarks
     * The menu must already be open: see {@link Menu.expectChecked}.
     *
     * @param name - The configured `checkItems` or `radioItems` name.
     * @param options - How long to retry each check.
     * @throws An assertion error if the menu is not open, or `aria-checked` is still not `"false"`
     * at the timeout.
     */
    public async expectUnchecked(
        name: TMenuCheckableName<TConfig>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.expectItemsShown(options);
        await expect(this.item(name).locator).toHaveAttribute('aria-checked', 'false', options);
    }

    /**
     * Asserts that an item is disabled, through `disabled` or `aria-disabled="true"`, retrying
     * until it is.
     *
     * @remarks
     * The menu must already be open: see {@link Menu.expectChecked}.
     *
     * @param name - The configured item name.
     * @param options - How long to retry each check.
     * @throws An assertion error if the menu is not open, or the item is still enabled at the
     * timeout.
     */
    public async expectItemDisabled(
        name: TMenuItemName<TConfig>,
        options?: TAssertionOptions,
    ): Promise<void> {
        await this.expectItemsShown(options);
        await this.item(name).expectDisabled(options);
    }

    /**
     * Returns a configured item by its stable name.
     *
     * @param name - The configured item name.
     * @returns The semantic menu item.
     */
    protected item(name: TMenuItemName<TConfig>): MenuItem {
        return itemNamed('Menu', this.items, name);
    }

    /**
     * Asserts that the menu is open, without opening it, before an item is read.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error that says to open the menu first.
     */
    private async expectItemsShown(options?: TAssertionOptions): Promise<void> {
        const message = 'Menu is not open: call open() first';
        await expect(this.control, message).toHaveAttribute(EXPANDED_ATTRIBUTE, 'true', options);
        await expect(this.popup, message).toBeVisible(options);
    }
}
