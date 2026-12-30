import { expect, type Locator } from '@playwright/test';
import { uiWord } from '../../../lib/settings/index.ts';
import { Button } from '../../atoms/button/index.ts';
import { Element } from '../../atoms/Element.ts';
import { GridCell } from '../../atoms/table/index.ts';
import { TextInput } from '../../atoms/form/index.ts';
import type { TButtonDefinition, TElementInstances } from '../../atoms/types.ts';
import { createRoleElement, resolveDefinition } from '../../atoms/util.ts';
import { BaseComponent } from '../../base/index.ts';
import type {
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import {
    assertUniqueLocatorNames,
    createExtraElements,
    definedOnly,
    partSources,
    resolvePopup,
} from '../../base/index.ts';
import { comparable, dayNumbers, languagesFrom, monthNames } from './page-language.ts';
import type { IDatePickerConfig, TDatePickerLocators } from './types.ts';

/** The locator names the parts above are exposed under when they differ from the key. */
const DATE_PICKER_RENAMES = {
    trigger: 'triggerButton',
    previousMonth: 'previousMonthButton',
    nextMonth: 'nextMonthButton',
    previousYear: 'previousYearButton',
    nextYear: 'nextYearButton',
} as const;

/** The furthest distance, in months, that {@link DatePicker.pick} searches either way (20 years). */
const MAX_MONTH_DISTANCE = 240;

/** The highest day of the next month that a calendar shows: at most two weeks of it. */
const LAST_DAY_OF_NEXT_MONTH = 14;

/**
 * Turns every run of white space into one plain space. Some calendars, such as that of jQuery UI, put
 * a non-breaking space between the month and the year.
 *
 * @param text - The text.
 * @returns The text, trimmed.
 */
const withPlainSpaces = (text: string): string => text.trim().replaceAll(/\s+/gu, ' ');

/** What is used of an element inside the page, where the code of a check has no DOM types. */
interface IPageElement {
    /** The document that it is in. */
    readonly ownerDocument: {
        /** Its `html` element. */
        readonly documentElement: {
            /** The language that it declares. */
            readonly lang: string;
        };
    };
    /** Finds the nearest element that matches, from this one outwards. */
    readonly closest: (selector: string) => {
        /** The language that it declares. */
        readonly lang: string;
    } | null;
}

/**
 * Reads the language that a page declares for an element, as in `<html lang="fr">`.
 *
 * @param element - The element.
 * @returns The language, or an empty text.
 */
async function declaredLanguage(element: Locator): Promise<string> {
    return element.evaluate(
        (node: IPageElement) =>
            node.closest('[lang]')?.lang ?? node.ownerDocument.documentElement.lang,
    );
}

/**
 * Creates a button for an optional definition.
 *
 * @param scope - The locator the button is resolved within.
 * @param definition - The button name or resolver, when configured.
 * @returns The button, or `undefined` when no definition is configured.
 */
function createOptionalButton(
    scope: Locator,
    definition: TButtonDefinition | undefined,
): Button | undefined {
    return definition === undefined
        ? undefined
        : createRoleElement(scope, 'button', definition, (locator) => new Button(locator));
}

/**
 * Returns the first day of the month that is `months` away from a date.
 *
 * @param date - The reference date.
 * @param months - The signed number of months to move.
 * @returns A local date on the first of the resulting month.
 */
function shiftMonths(date: Date, months: number): Date {
    return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

/**
 * A date picker dialog: a text input and a "Choose date" button that opens a modal calendar grid.
 *
 * @remarks
 * `root` is the wrapper holding the input and the trigger. The dialog is usually portalled outside
 * it, so it is looked up page-wide; its heading, month buttons and grid are scoped to the dialog.
 * It extends `BaseComponent` rather than `OpenableComponent` because "open" means the dialog, not
 * the root, is visible.
 *
 * Elements configured under `elements` are scoped to the root. For confirm or cancel buttons inside
 * the dialog, use a resolver such as `(scope) => scope.page().getByRole('button', { name: 'OK' })`.
 * Day cells are matched by name within the grid. If days of the neighbouring months are shown too,
 * {@link DatePicker.pick} chooses the one in the month that the heading names. A calendar that names
 * its days in full, such as "May 9, 2030", needs `dayName`.
 *
 * @typeParam TConfig - The date picker configuration, inferred from the constructor argument.
 *
 * @example
 * ```ts
 * const picker = new DatePicker(page.getByTestId('departure'), {
 *     elements: { clear: button('Clear') },
 * });
 * await picker.pick(new Date(2020, 1, 14));
 * await picker.expectValue('02/14/2020');
 * ```
 *
 * @public
 */
export class DatePicker<
    TConfig extends IDatePickerConfig = TUnnamedConfig<IDatePickerConfig>,
> extends BaseComponent<TDatePickerLocators<TConfig>> {
    /** The date text input. */
    public readonly input: TextInput;
    /** The button that opens the dialog. */
    public readonly trigger: Button;
    /** The calendar dialog. */
    public readonly dialog: Element;
    /** The month and year heading. */
    public readonly heading: Element;
    /** The day grid. */
    public readonly grid: Element;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The previous month button. */
    private readonly previousMonthControl: Button;
    /** The next month button. */
    private readonly nextMonthControl: Button;
    /** The previous year button, when configured. */
    private readonly previousYearControl: Button | undefined;
    /** The next year button, when configured. */
    private readonly nextYearControl: Button | undefined;
    /** Formats the heading for a month, when the page's own language does not say how. */
    private readonly monthLabel: IDatePickerConfig['monthLabel'];
    /** Names a day cell, when that is not the number of the day. */
    private readonly dayName: IDatePickerConfig['dayName'];
    /** Whether selecting a day closes the dialog. */
    private readonly closesOnSelect: boolean;

    /**
     * Creates a date picker with the default parts, which follow the WAI-ARIA example.
     *
     * @param root - The locator for the wrapper that holds the input and trigger.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a date picker from its wrapper and a configuration.
     *
     * @param root - The locator for the wrapper that holds the input and trigger.
     * @param config - The part overrides, formatters and extra elements, all optional.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IDatePickerConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IDatePickerConfig, IDatePickerConfig> = {},
    ) {
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('DatePicker', [
            ['input', 'input'],
            ['triggerButton', 'trigger'],
            ['dialog', 'dialog'],
            ['heading', 'heading'],
            ['previousMonthButton', 'previousMonth'],
            ['nextMonthButton', 'nextMonth'],
            ['grid', 'grid'],
            ...partSources(config, ['previousYear', 'nextYear'], DATE_PICKER_RENAMES),
            ...extra.sources,
        ]);

        const dialogLocator = resolvePopup(root, 'dialog', config.dialog);
        const input = createRoleElement(
            root,
            'textbox',
            config.input ?? root.getByRole('textbox').first(),
            (locator) => new TextInput(locator),
        );
        const trigger = createRoleElement(
            root,
            'button',
            config.trigger ?? uiWord('chooseDate', /choose date/i),
            (locator) => new Button(locator),
        );
        const heading = resolveDefinition(
            dialogLocator,
            config.heading,
            dialogLocator.getByRole('heading').first(),
        );
        const grid = resolveDefinition(dialogLocator, config.grid, dialogLocator.getByRole('grid'));
        const previousMonth = createRoleElement(
            dialogLocator,
            'button',
            config.previousMonth ?? uiWord('previousMonth', /previous month/i),
            (locator) => new Button(locator),
        );
        const nextMonth = createRoleElement(
            dialogLocator,
            'button',
            config.nextMonth ?? uiWord('nextMonth', /next month/i),
            (locator) => new Button(locator),
        );
        const previousYear = createOptionalButton(dialogLocator, config.previousYear);
        const nextYear = createOptionalButton(dialogLocator, config.nextYear);

        super(root, {
            input: input.locator,
            triggerButton: trigger.locator,
            dialog: dialogLocator,
            heading,
            previousMonthButton: previousMonth.locator,
            nextMonthButton: nextMonth.locator,
            grid,
            ...definedOnly({
                previousYearButton: previousYear?.locator,
                nextYearButton: nextYear?.locator,
            }),
            ...extra.locators,
        });
        this.input = input;
        this.trigger = trigger;
        this.dialog = new Element(dialogLocator);
        this.heading = new Element(heading);
        this.grid = new Element(grid);
        this.previousMonthControl = previousMonth;
        this.nextMonthControl = nextMonth;
        this.previousYearControl = previousYear;
        this.nextYearControl = nextYear;
        this.monthLabel = config.monthLabel;
        this.dayName = config.dayName;
        this.closesOnSelect = config.closesOnSelect ?? true;
        this.elements = extra.elements;
    }

    /**
     * Reports whether the dialog is visible. Reads once and does not retry.
     *
     * @returns `true` when the dialog is visible.
     */
    public async isOpen(): Promise<boolean> {
        return await this.dialog.locator.isVisible();
    }

    /**
     * Opens the dialog by clicking the trigger, then waits for it to be visible.
     *
     * @remarks
     * Does nothing if the dialog is already open.
     *
     * @throws An assertion error if the dialog is not visible at the timeout.
     */
    public async open(): Promise<void> {
        if (!(await this.isOpen())) {
            await this.trigger.click();
        }
        await this.expectOpen();
    }

    /**
     * Closes the dialog by pressing Escape if it is open, then waits for it to be hidden.
     *
     * @throws An assertion error if the dialog is still visible at the timeout.
     */
    public async close(): Promise<void> {
        // Escape on a closed dialog would dismiss whatever else is open.
        if (await this.isOpen()) {
            await this.root.page().keyboard.press('Escape');
        }
        await this.expectClosed();
    }

    /**
     * Asserts that the dialog is visible, retrying until it is or the timeout passes.
     *
     * @param options - How long to retry.
     * @throws An assertion error if the dialog is hidden at the timeout.
     */
    public async expectOpen(options?: TAssertionOptions): Promise<void> {
        await this.dialog.expectVisible(options);
    }

    /**
     * Asserts that the date picker is on the page and its dialog is hidden, retrying until both
     * hold or the timeout passes.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if the date picker is missing or the dialog is visible at the
     * timeout.
     */
    public async expectClosed(options?: TAssertionOptions): Promise<void> {
        await expect(this.root, 'DatePicker is not on the page').toBeAttached(options);
        await this.dialog.expectHidden(options);
    }

    /**
     * Fills the date input with text.
     *
     * @param text - The text to enter, in the format the page expects.
     * @param options - Playwright's options for the fill.
     * @throws A Playwright `TimeoutError` if the input is not actionable.
     */
    public async fill(text: string, options?: TActionOptions<'fill'>): Promise<void> {
        await this.input.fill(text, options);
    }

    /**
     * Asserts that the date input has the value, retrying until it does.
     *
     * @param text - The expected value, or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the value differs at the timeout.
     */
    public async expectValue(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await this.input.expectValue(text, options);
    }

    /**
     * Reads the month heading of the open calendar, such as "February 2020". Reads once.
     *
     * @returns The heading's rendered text, with every kind of space as a plain one.
     * @throws A Playwright `TimeoutError` if the heading does not exist in time.
     */
    public async displayedMonth(): Promise<string> {
        return withPlainSpaces(await this.heading.text());
    }

    /**
     * Shows the next month and waits for the heading to change.
     *
     * @throws An assertion error if the heading does not change at the timeout.
     */
    public async nextMonthView(): Promise<void> {
        await this.stepMonth(this.nextMonthControl);
    }

    /**
     * Shows the previous month and waits for the heading to change.
     *
     * @throws An assertion error if the heading does not change at the timeout.
     */
    public async previousMonthView(): Promise<void> {
        await this.stepMonth(this.previousMonthControl);
    }

    /**
     * Shows the next year and waits for the heading to change.
     *
     * @throws If no `nextYear` button is configured, or an assertion error if the heading does not
     * change at the timeout.
     */
    public async nextYearView(): Promise<void> {
        await this.stepYear(this.nextYearControl, 'nextYear');
    }

    /**
     * Shows the previous year and waits for the heading to change.
     *
     * @throws If no `previousYear` button is configured, or an assertion error if the heading
     * does not change at the timeout.
     */
    public async previousYearView(): Promise<void> {
        await this.stepYear(this.previousYearControl, 'previousYear');
    }

    /**
     * Chooses a date: opens the dialog, navigates to the date's month, then clicks the day.
     *
     * @remarks
     * The months are read in the language that the page declares, as in `<html lang="fr">`, or in
     * English, unless `monthLabel` says how they are written. The offset is found deterministically by
     * comparing the current heading with months up to 240 either side of the target, then the month buttons are
     * clicked that many times, waiting for the heading after each click. A target 12 or more
     * months away is first approached by whole years, when that direction's year button is
     * configured. With
     * `closesOnSelect: false` the dialog stays open and the day is asserted selected; click the
     * confirm button afterwards.
     *
     * @param date - The date to choose; only its year, month and day are used.
     * They are read in local time, so write `new Date(2026, 11, 24)`: `new Date('2026-12-24')` is
     * the day before in places west of UTC.
     * @throws If the heading is not within 20 years of the date, or an assertion error or
     * Playwright `TimeoutError` if a step does not complete in time.
     */
    public async pick(date: Date): Promise<void> {
        await this.open();
        const current = await this.displayedMonth();
        const languages = languagesFrom(await declaredLanguage(this.heading.locator));
        const offset = this.monthOffset(current, date, languages);
        if (offset === undefined) {
            throw new Error(
                `DatePicker heading "${current}" is not within ${String(MAX_MONTH_DISTANCE)} months of ${this.monthLabels(date, languages)[0] ?? ''}. Check the \`monthLabel\` option, and the \`lang\` of the page.`,
            );
        }
        await this.travel(offset);
        await this.expectHeading(date, languages);

        const cell = await this.dayCell(date, languages);
        if (this.closesOnSelect) {
            await cell.click();
            await this.expectClosed();
        } else {
            await cell.select();
        }
    }

    /**
     * Finds the cell of a day in the month on screen.
     *
     * @remarks
     * Many calendars fill the first and last weeks with days of the neighbouring months, so a number
     * can be there twice. The month before ends with high numbers and the month after begins with low
     * ones, so a low number is the first of the two and a high one is the last. That only holds for
     * plain day numbers in one grid; anything else that matches twice stays an error.
     *
     * @param date - The day.
     * @param languages - The languages of the page.
     * @returns The cell.
     */
    private async dayCell(date: Date, languages: readonly string[]): Promise<GridCell> {
        const own = this.dayName?.(date);
        const names = own === undefined ? dayNumbers(date, languages) : [own];
        const grid = this.grid.locator;
        // Older calendars, such as that of jQuery UI, are plain tables without the `grid` role.
        const cells = names
            .flatMap((name) => [
                grid.getByRole('gridcell', { name, exact: true }),
                grid.getByRole('cell', { name, exact: true }),
            ])
            .reduce((all, each) => all.or(each));
        const day = date.getDate();
        if (names[0] !== String(day) || (await grid.count()) !== 1) {
            return new GridCell(cells);
        }
        return new GridCell(day <= LAST_DAY_OF_NEXT_MONTH ? cells.first() : cells.last());
    }

    /**
     * Moves the calendar by a number of months, using a year button for each whole year when one
     * is configured.
     *
     * @param offset - The signed number of months to move.
     */
    private async travel(offset: number): Promise<void> {
        const forward = offset > 0;
        const year = forward ? this.nextYearControl : this.previousYearControl;
        const month = forward ? this.nextMonthControl : this.previousMonthControl;
        const years = year === undefined ? 0 : Math.floor(Math.abs(offset) / 12);
        for (let step = 0; step < years; step++) {
            await this.stepYear(year, forward ? 'nextYear' : 'previousYear');
        }
        for (let step = years * 12; step < Math.abs(offset); step++) {
            await this.stepMonth(month);
        }
    }

    /**
     * Finds how many months to move forward (positive) or back (negative) from the heading to the
     * target month.
     *
     * @param heading - The current heading text.
     * @param target - The date to reach.
     * @param languages - The languages of the page.
     * @returns The signed offset, or `undefined` when no month within range matches the heading.
     */
    private monthOffset(
        heading: string,
        target: Date,
        languages: readonly string[],
    ): number | undefined {
        const isShown = (months: number): boolean =>
            this.isMonth(heading, shiftMonths(target, months), languages);
        for (let distance = 0; distance <= MAX_MONTH_DISTANCE; distance++) {
            if (isShown(-distance)) {
                return distance;
            }
            if (isShown(distance)) {
                return -distance;
            }
        }
        return undefined;
    }

    /**
     * Lists how the heading may write a month.
     *
     * @param date - A date in the month.
     * @param languages - The languages of the page.
     * @returns The texts, the most likely first.
     */
    private monthLabels(date: Date, languages: readonly string[]): readonly string[] {
        const own = this.monthLabel?.(date);
        return own === undefined ? monthNames(date, languages) : [own];
    }

    /**
     * Whether a heading is that of a month.
     *
     * @param heading - The heading's text.
     * @param date - A date in the month.
     * @param languages - The languages of the page.
     * @returns `true` when it is.
     */
    private isMonth(heading: string, date: Date, languages: readonly string[]): boolean {
        const shown = comparable(heading);
        return this.monthLabels(date, languages).some((label) => comparable(label) === shown);
    }

    /**
     * Clicks a month button and waits for the heading to change.
     *
     * @param control - The next or previous month button.
     */
    private async stepMonth(control: Button): Promise<void> {
        await this.open();
        const before = await this.displayedMonth();
        await control.click();
        await expect.poll(async () => await this.displayedMonth()).not.toBe(before);
    }

    /**
     * Clicks a year button and waits for the heading to change.
     *
     * @param control - The configured year button, if any.
     * @param key - The configuration key, for the error message.
     */
    private async stepYear(control: Button | undefined, key: string): Promise<void> {
        if (control === undefined) {
            throw new Error(`DatePicker has no ${key} button. Pass \`${key}\` to use it.`);
        }
        await this.open();
        const before = await this.displayedMonth();
        await control.click();
        await expect.poll(async () => await this.displayedMonth()).not.toBe(before);
    }

    /**
     * Asserts that the heading shows the month of a date.
     *
     * @param date - A date in the expected month.
     * @param languages - The languages of the page.
     */
    private async expectHeading(date: Date, languages: readonly string[]): Promise<void> {
        const [expected = ''] = this.monthLabels(date, languages);
        await expect
            .poll(async () => {
                const heading = await this.displayedMonth();
                return this.isMonth(heading, date, languages) ? expected : heading;
            })
            .toBe(expected);
    }
}
