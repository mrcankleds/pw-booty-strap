import type { Locator } from '@playwright/test';
import type {
    TButtonDefinition,
    TElementLocators,
    TPartDefinition,
    TRoleDefinition,
} from '../../atoms/types.ts';
import type { IElementsConfig, TConfigElements, TPartLocators } from '../../base/index.ts';

/**
 * Configuration used to construct a date picker.
 *
 * @remarks
 * Every property is optional; the defaults follow the WAI-ARIA Authoring Practices "date picker
 * dialog", so `new DatePicker(root)` works. Wherever a string is an accessible name, it
 * is matched exactly, and a regular expression matches part of the name.
 *
 * @public
 */
export interface IDatePickerConfig extends IElementsConfig {
    /**
     * The date text input inside the root. A string is its exact accessible name. Defaults to the
     * first textbox.
     * A raw locator or `(root) => Locator` is also accepted. Optional: when omitted, the default
     * applies.
     */
    readonly input?: TRoleDefinition;
    /**
     * The button that opens the dialog, inside the root. Defaults to `ui.words.chooseDate`,
     * or a button named "Choose date".
     * A string is an exact button name; a raw locator or `(root) => Locator` is also accepted. The
     * default name is matched case-insensitively as a substring. Optional.
     */
    readonly trigger?: TButtonDefinition;
    /**
     * The calendar dialog, which is usually outside the root. A string is an exact dialog name
     * looked up page-wide. Defaults to any page-wide `dialog`.
     * A raw locator or `(root) => Locator` is also accepted. Optional: when omitted, the default
     * applies.
     */
    readonly dialog?: TRoleDefinition;
    /**
     * The month and year heading, scoped to the dialog. Defaults to the dialog's first heading.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly heading?: TPartDefinition;
    /**
     * The previous month button, scoped to the dialog. Defaults to `ui.words.previousMonth`,
     * or a button named "previous month".
     * A string is an exact button name; a raw locator or a resolver that receives the dialog is
     * also accepted. The default name is matched case-insensitively as a substring. Optional.
     */
    readonly previousMonth?: TButtonDefinition;
    /**
     * The next month button, scoped to the dialog. Defaults to `ui.words.nextMonth`, or a
     * button named "next month".
     * A string is an exact button name; a raw locator or a resolver that receives the dialog is
     * also accepted. The default name is matched case-insensitively as a substring. Optional.
     */
    readonly nextMonth?: TButtonDefinition;
    /**
     * The optional previous year button, scoped to the dialog.
     * A string is an exact button name; a raw locator or a resolver that receives the dialog is
     * also accepted. There is no default: when omitted, `previousYearView()` throws.
     */
    readonly previousYear?: TButtonDefinition;
    /**
     * The optional next year button, scoped to the dialog.
     * A string is an exact button name; a raw locator or a resolver that receives the dialog is
     * also accepted. There is no default: when omitted, `nextYearView()` throws.
     */
    readonly nextYear?: TButtonDefinition;
    /**
     * The day grid, scoped to the dialog. Defaults to the dialog's `grid`.
     * Accepts a raw locator or a `(root) => Locator` resolver. A resolver receives the dialog.
     * Optional.
     */
    readonly grid?: TPartDefinition;
    /**
     * Formats the heading text for the month containing a date. Defaults to the full month and the year
     * in the language that the page declares, as in `<html lang="fr">`, or in English, such as
     * "février 2020" or "February 2020". Capital letters and spaces may differ.
     * Accepts a function from a date to the heading text. Optional: when omitted, the default
     * applies.
     */
    readonly monthLabel?: (date: Date) => string;
    /**
     * The accessible name of a day's `gridcell` or `cell`, as an exact string or a pattern. Defaults to the
     * day of the month as a number, matched exactly, also as the page's language writes it.
     * Accepts a function from a date to a name. Optional: when omitted, the default applies.
     */
    readonly dayName?: (date: Date) => string | RegExp;
    /**
     * Whether choosing a day closes the dialog, as in the APG example. Defaults to `true`. Set to
     * `false` for pickers with OK and Cancel buttons; click the confirm button from `elements`.
     * Accepts a boolean. Optional.
     */
    readonly closesOnSelect?: boolean;
}

/**
 * Raw locators exposed by a configured date picker.
 *
 * @typeParam TConfig - The date picker configuration.
 * @public
 */
export type TDatePickerLocators<TConfig extends IDatePickerConfig> = Readonly<{
    /** The date text input. */
    input: Locator;
    /** The button that opens the dialog. */
    triggerButton: Locator;
    /** The calendar dialog. */
    dialog: Locator;
    /** The month and year heading. */
    heading: Locator;
    /** The previous month button. */
    previousMonthButton: Locator;
    /** The next month button. */
    nextMonthButton: Locator;
    /** The day grid. */
    grid: Locator;
}> &
    TPartLocators<'previousYearButton' | 'nextYearButton'> &
    TElementLocators<TConfigElements<TConfig>>;
