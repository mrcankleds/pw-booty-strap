import { Button } from './button/Button.ts';
import { defineElement } from './define-element.ts';
import type { ElementDescriptor } from './ElementDescriptor.ts';
import { Checkbox, Radio, Slider, Switch, TextInput } from './form/index.ts';
import { MenuItem, Option, Tab, TreeItem } from './item/index.ts';
import { Link } from './Link.ts';
import { ProgressBar } from './ProgressBar.ts';
import { Cell, ColumnHeader, Row } from './table/index.ts';
import type { TRoleDefinition } from './types.ts';

/**
 * Declares a button, found by its accessible name.
 *
 * @example
 * ```ts
 * button('Sign in');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Button}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function button(definition: TRoleDefinition): ElementDescriptor<Button> {
    return defineElement(Button, definition);
}

/**
 * Declares a link, found by its accessible name.
 *
 * @example
 * ```ts
 * link('Help');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Link}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function link(definition: TRoleDefinition): ElementDescriptor<Link> {
    return defineElement(Link, definition);
}

/**
 * Declares a text box, found by its accessible name.
 *
 * @remarks
 * A name finds text, password, search and number inputs.
 *
 * @example
 * ```ts
 * textInput('Email');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link TextInput}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function textInput(definition: TRoleDefinition): ElementDescriptor<TextInput> {
    return defineElement(TextInput, definition);
}

/**
 * Declares a checkbox, found by its accessible name.
 *
 * @example
 * ```ts
 * checkbox('Remember me');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Checkbox}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function checkbox(definition: TRoleDefinition): ElementDescriptor<Checkbox> {
    return defineElement(Checkbox, definition);
}

/**
 * Declares a radio button, found by its accessible name.
 *
 * @example
 * ```ts
 * radio('Next day delivery');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Radio}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function radio(definition: TRoleDefinition): ElementDescriptor<Radio> {
    return defineElement(Radio, definition);
}

/**
 * Declares an on/off switch, found by its accessible name.
 *
 * @remarks
 * Named `toggleSwitch` because `switch` is a reserved word in JavaScript.
 *
 * @example
 * ```ts
 * toggleSwitch('Notifications');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Switch}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function toggleSwitch(definition: TRoleDefinition): ElementDescriptor<Switch> {
    return defineElement(Switch, definition);
}

/**
 * Declares a slider, found by its accessible name.
 *
 * @example
 * ```ts
 * slider('Volume');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Slider}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function slider(definition: TRoleDefinition): ElementDescriptor<Slider> {
    return defineElement(Slider, definition);
}

/**
 * Declares a progress bar, found by its accessible name.
 *
 * @example
 * ```ts
 * progressBar('Upload');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link ProgressBar}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function progressBar(definition: TRoleDefinition): ElementDescriptor<ProgressBar> {
    return defineElement(ProgressBar, definition);
}

/**
 * Declares one tab, found by its accessible name.
 *
 * @remarks
 * For a whole set of tabs and their panels, use the `Tabs` component.
 *
 * @example
 * ```ts
 * tab('Profile');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Tab}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function tab(definition: TRoleDefinition): ElementDescriptor<Tab> {
    return defineElement(Tab, definition);
}

/**
 * Declares one menu item, found by its accessible name.
 *
 * @remarks
 * For a whole menu and the button that opens it, use the `Menu` component.
 *
 * @example
 * ```ts
 * menuItem('Delete');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link MenuItem}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function menuItem(definition: TRoleDefinition): ElementDescriptor<MenuItem> {
    return defineElement(MenuItem, definition);
}

/**
 * Declares one option of a list, found by its accessible name.
 *
 * @remarks
 * For a whole list, use the `Listbox`, `Select` or `Combobox` component.
 *
 * @example
 * ```ts
 * option('United Kingdom');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Option}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function option(definition: TRoleDefinition): ElementDescriptor<Option> {
    return defineElement(Option, definition);
}

/**
 * Declares one item of a tree, found by its accessible name.
 *
 * @remarks
 * For a whole tree, use the `TreeView` component.
 *
 * @example
 * ```ts
 * treeItem('Documents');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link TreeItem}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function treeItem(definition: TRoleDefinition): ElementDescriptor<TreeItem> {
    return defineElement(TreeItem, definition);
}

/**
 * Declares one table row, found by its accessible name.
 *
 * @remarks
 * For a whole table, use the `Table` component. A row's name is the text of all its cells, so a regular
 * expression usually suits it.
 *
 * @example
 * ```ts
 * row(/^Mug/);
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Row}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function row(definition: TRoleDefinition): ElementDescriptor<Row> {
    return defineElement(Row, definition);
}

/**
 * Declares one table cell, found by its accessible name.
 *
 * @remarks
 * For a whole table, use the `Table` component.
 *
 * @example
 * ```ts
 * cell('£4.00');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link Cell}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function cell(definition: TRoleDefinition): ElementDescriptor<Cell> {
    return defineElement(Cell, definition);
}

/**
 * Declares one column header, found by its accessible name.
 *
 * @remarks
 * For a whole table, use the `Table` component.
 *
 * @example
 * ```ts
 * columnHeader('Price');
 * ```
 *
 * @param definition - The accessible name (an exact string, or a regular expression that matches
 * part of it), a raw locator, or a `(root) => Locator` function.
 * @returns A part that becomes a {@link ColumnHeader}, for a page's `sections`, `defineComponent` or a
 * component's `elements`.
 * @public
 */
export function columnHeader(definition: TRoleDefinition): ElementDescriptor<ColumnHeader> {
    return defineElement(ColumnHeader, definition);
}
