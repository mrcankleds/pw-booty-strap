# Component Library

Ready-made, typed wrappers for common UI patterns. [Back to the index](README.md). Read
[Page Objects](page-objects.md) first for the ideas they build on.

Each component finds its parts by the roles that the WAI-ARIA Authoring Practices give its pattern.
You tell it the names that vary between apps, in a typed map. Each is an exact accessible name, a raw
locator, or a function that finds the part inside the component's root. In return you get methods to
open, choose, wait and assert, which tests otherwise write by hand. Every one also accepts `elements` for extra content and exposes typed `locators`.

**On this page:** [Choosing a Select Class](#choosing-a-select-class) · [Vocabulary](#vocabulary) ·
[Strictness Rules](#strictness-rules) · [Dialog](#dialog) ·
[Component Reference](#component-reference) · [Component Libraries](#component-libraries) ·
[Sites That Are Not in English](#sites-that-are-not-in-english) ·
[Examples](#examples) ·
[Elements](#element-wrappers) · [Types Without Importing Them](#types-without-importing-them)

## Choosing a Select Class

Four classes choose from a list. Pick by what you see in the page:

| What you see in the page                                                             | Class          |
| ------------------------------------------------------------------------------------ | -------------- |
| A native `<select>` element                                                          | `Select`       |
| A list of options that is always on show (`role="listbox"`, with nothing to open it) | `Listbox`      |
| A box you can type in, which suggests options                                        | `Combobox`     |
| A custom control you click to open a list, and cannot type in                        | `CustomSelect` |

## Vocabulary

The same names mean the same thing on every component that has them.

| Name                                           | Meaning                                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `select(name)`                                 | Chooses a configured item. `Combobox.selectText(text)` takes any option text.             |
| `expectSelected(name or list)`                 | Exactly these are selected, and no other configured item.                                 |
| `selectedName()`, `selectedNames()`            | Reads one name (or `undefined`), or a list. `CheckboxGroup` has `checkedNames()`.         |
| `expectText`, `expectMessage`, `expectTitle`   | The text contains this. `expectError`, `expectDescription` and `expectPanelText` also do. |
| `expectExactText`, `expectExactMessage`, …     | The whole text is this. Every text assertion above has such a twin.                       |
| `next()`, `previous()`, `goTo(x)`              | Moves through a `Pagination`, `Stepper` or `Carousel`.                                    |
| `goToFirst()`, `goToLast()`                    | `Pagination` only.                                                                        |
| `currentPage()`, `currentStep()`               | Reads the position once. `Carousel` has `currentSlide()`.                                 |
| `expectCurrent(x)`                             | Waits until that page, step, slide, breadcrumb or navigation link is current.             |
| `isVisible()`, `expectVisible`, `expectHidden` | On every component: whether its root is visible. Elements have the two assertions.        |
| `open()`, `close()`                            | Opens or closes a component. See the rules below for `close()`.                           |

`next()` and `previous()` wait until the page, step or slide has changed. So does `Carousel.goTo`,
but `goTo`, `goToFirst` and `goToLast` of a `Pagination` or `Stepper` only click, so follow them with
`expectCurrent`.

Names, labels, values and lists match exactly. To check that one item is selected without caring
about the others, assert on the item: `await tree.items.readme.expectSelected()`.

Every assertion takes `{ timeout }`. Actions on elements (`click`, `fill`, `check` and so on) take
Playwright's options, as do the component methods that perform one such action, such as
`Select.select`, `TextField.fill` and `Pagination.next`. Methods that take several steps, such as
`open()`, `close()` and `Listbox.select`, take none. To pass options there, act on the item itself:
`await listbox.options.apple.click({ timeout: 10_000 })`.

## Strictness Rules

- **Assertions never change the page.** They do not open, click or expand anything, so do that
  first
- **A missing widget fails.** An assertion that could pass only because the component is not on the
  page first requires it to be there, and says so (`"Pagination is not on the page"`).
  `expectHidden` is the way to assert absence; `expectClosed` on a `Dialog`, `AlertDialog`,
  `Drawer`, `Popover` or `Tooltip` also counts an absent panel as closed
- **`close()` with a trigger.** A component that can also open itself (`Menu`, `CustomSelect`,
  `Combobox`, `Popover`, `DatePicker`, a `Drawer` with a `trigger`) does nothing when already
  closed
- **`close()` without a trigger.** A `Dialog` or a trigger-less `Drawer` waits for it to open, then
  closes it, and fails with `"Dialog is not open"` or `"Drawer is not open"`. `AlertDialog.confirm()`
  and `cancel()` do the same
- **`rowWhere` with several matches.** A string matches a whole cell, and a regular expression part
  of one. If several rows match, acting or asserting on the row fails with Playwright's strict mode
  error (`cellTexts()` instead returns the cells of them all). Match on a column with unique values,
  narrow the row, `new Row(row.locator.filter({ hasText: 'London' }))`, or take one on purpose,
  `new Row(row.locator.first())`
- **`CustomSelect` while closed.** `expectSelected` with one option, configured by name, reads the
  trigger's text. For a list, or an option configured as a locator, call `open()` first

## Dialog

`Dialog` takes its container as the first constructor argument. Its required `closeButton` can be
the button's exact accessible name, a raw locator, or a function that finds the button inside the
dialog. `close()` waits for the dialog to be open, clicks the button and waits for the container to
become hidden. Optional `header`, `body` and `footer` locators are kept
as `dialog.locators.header`, `.body` and `.footer`.

`closeWithEscape()` closes the dialog with the keyboard instead, and `expectFocusInside()` checks
that focus is on the dialog or something in it.

Everything else in the dialog goes in `elements`, under names you choose:

```ts
import { Dialog, button, textInput } from 'pw-booty-strap/pom';

const dialog = new Dialog(page.getByRole('dialog', { name: 'Edit profile' }), {
    closeButton: 'Close',
    elements: {
        name: textInput('Name'),
        save: button('Save'),
        hint: (root) => root.getByTestId('hint'),
    },
});

await dialog.elements.name.fill('Ada');
await dialog.elements.save.click();
```

The entries are the same [parts](page-objects.md#parts-of-a-page) as on a page, except that a whole
component cannot be one, and a raw locator can. Each has its raw locator under the same name, such
as `dialog.locators.save`. A name that the dialog already uses there, such as `closeButton`, is
refused when the dialog is created. `isOpen()` and `isClosed()` are immediate checks; use `expectOpen()` and
`expectClosed()` when the state changes asynchronously.

You can extend a built-in component or `Button` to add project-specific behaviour:

```ts
import type { Locator } from '@playwright/test';
import { Button, Dialog, defineElement } from 'pw-booty-strap/pom';

class ConfirmButton extends Button {
    public async confirm(): Promise<void> {
        await this.click();
    }
}

const CONFIRM = {
    closeButton: 'Close',
    elements: { confirm: defineElement(ConfirmButton, 'Confirm') },
};

class ConfirmDialog extends Dialog<typeof CONFIRM> {
    public constructor(root: Locator) {
        super(root, CONFIRM);
    }

    public async confirmAndClose(): Promise<void> {
        // Here, confirming leaves the dialog open.
        await this.elements.confirm.confirm();
        await this.close();
    }
}

const dialog = new ConfirmDialog(page.getByRole('dialog'));

await dialog.confirmAndClose();
```

## Component Reference

### Molecules

A molecule does one small job, such as a text field, a select or an alert.

`Alert`, `Toast`, `TextField`, `Pagination`, `Breadcrumb`, `Combobox` and `Card` need no configuration,
and neither do the [organisms](#organisms) `Carousel`, `DatePicker` and `Drawer`. For example,
`new Alert(root)` and `new DatePicker(root)` work as they are.

| Component       | Anchor (`root`) and required parts                                                    | Typical methods                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Alert`         | `role="alert"` or `role="status"`; all parts optional                                 | `expectMessage`, `expectTitle`, `dismiss`, `expectSeverity`, `expectHidden`                                                                                        |
| `Toast`         | As `Alert`                                                                            | `expectAutoDismissed`, `action` (click and wait for it to disappear)                                                                                               |
| `TextField`     | Field wrapper; optional `input`, `description`, `error`                               | `fill`, `clear`, `expectValue`, `expectLabel`, `expectRequired`, `expectDescription`, `expectExactDescription`, `expectError`, `expectExactError`, `expectNoError` |
| `CheckboxGroup` | Group (`fieldset` or `role="group"`); `checkboxes` → `checkbox`es                     | `check`, `uncheck`, `setChecked` (exact set), `checkedNames`, `expectChecked`                                                                                      |
| `RadioGroup`    | `radiogroup` or `fieldset`; `radios` → `radio`s                                       | `select`, `selectedName`, `expectSelected`, `expectNoneSelected`, `selectNext`, `selectPrevious`                                                                   |
| `Select`        | The native `<select>`; `options` → option labels                                      | `select`, `selectMany`, `selectedName`, `selectedNames`, `expectSelected`                                                                                          |
| `CustomSelect`  | Wrapper of a select-only `combobox`; `options` → `option`s in a (portalled) `listbox` | `open`, `close`, `select`, `expectSelected`, `expectOpen`, `expectClosed`                                                                                          |
| `Listbox`       | Standalone `listbox`; `options` → `option`s                                           | `select`, `selectMany`, `selectedNames`, `expectSelected`, `expectNotSelected`                                                                                     |
| `Combobox`      | Wrapper of an editable `combobox`; optional `options` in a (portalled) `listbox`      | `search`, `type`, `select`, `selectText`, `expectOptions`, `expectOptionCount`, `expectValue`                                                                      |
| `Pagination`    | `nav`; optional `previous`, `next`, `first`, `last` controls                          | `next`, `previous`, `goTo`, `goToFirst`, `goToLast`, `currentPage`, `expectCurrent`, `expectFirstPage`, `expectLastPage`                                           |
| `Breadcrumb`    | `nav`; optional `links` → `link`s                                                     | `labels`, `expectTrail`, `navigateTo`, `navigateToText`, `currentLabel`, `expectCurrent`                                                                           |
| `Tooltip`       | `tooltip` + `trigger` (`Tooltip.forTrigger` follows `aria-describedby`)               | `show`, `showByFocus`, `hide`, `text`, `expectText`, `expectExactText`                                                                                             |
| `Card`          | any region; optional `title` (first heading), `link` (first link), `elements`         | `title`, `expectTitle`, `expectExactTitle`, `open`                                                                                                                 |
| `RangeSlider`   | Wrapper of a multi-thumb slider; `thumbs` → `slider`s                                 | `setValue`, `setRange` (safe move order), `values`, `expectValues`                                                                                                 |

### Organisms

An organism is a region that holds or controls other content, such as a table, a menu or a tab set.

| Component     | Anchor (`root`) and required parts                                                       | Typical methods                                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Accordion`   | Container; `items` → header `button`s with `aria-expanded`                               | `expand`, `collapse`, `expandAll`, `collapseAll`, `expectOnlyExpanded` (name or list), `panel` (via `aria-controls`), `expectPanelText`, `expectExactPanelText` |
| `Dialog`      | The dialog; `closeButton`, optional `header`/`body`/`footer`, `elements`                 | `close`, `closeWithEscape`, `expectFocusInside`, `expectOpen`, `expectClosed`                                                                                   |
| `Tabs`        | Wrapper of `tablist` and panels; `tabs` → `tab`s                                         | `select`, `selectedName`, `expectSelected`, `selectNext`, `selectPrevious`, `expectPanelText`, `expectExactPanelText`                                           |
| `Menu`        | Region holding the `trigger`; `items`, `checkItems`, `radioItems`                        | `open`, `select`, `toggleItem`, `expectChecked`, `close` (Escape, focus returns), `openWithKeyboard`                                                            |
| `Drawer`      | The panel; optional external `trigger`, `closeButton`, `overlay`                         | `open`, `close`, `closeWithEscape`, `closeByOverlay`, `toggle`, `expectFocusInside`, `expectFocusReturned`, `expectSide`                                        |
| `Table`       | `table` or `grid`; `columns` → `columnheader`s; `rows` if it has other rows              | `row`, `rowWhere`, `cell`, `rowCount`, `expectRowCount`, `columnTexts`, `expectColumnTexts`, `sortBy`, `expectSortedBy`, `expectEmpty`                          |
| `Navigation`  | `nav`; `links` → `link`s, optional `sections` → disclosure `button`s                     | `navigateTo`, `currentLink`, `expectCurrent`, `expandSection`, `collapseSection`                                                                                |
| `AlertDialog` | `alertdialog`; `confirmButton`, optional `cancelButton`/`message`, `elements`            | `confirm`, `cancel`, `message`, `expectMessage`, `expectExactMessage`, `expectOpen`, `expectClosed`                                                             |
| `Popover`     | panel + page-wide `trigger`; optional `closeButton`, `elements`                          | `open`, `close`, `toggle`, `expectTriggerExpanded`, `expectTriggerCollapsed`                                                                                    |
| `DatePicker`  | Wrapper of the input and trigger; page-wide `dialog` with a day `grid`                   | `open`, `pick(date)` (navigates months), `displayedMonth`, `fill`, `expectValue`                                                                                |
| `TreeView`    | `tree`; `items` → `treeitem`s at any depth; optional `toggle` for trees of links         | `expand`, `expandPath`, `collapseAll`, `select`, `selectedNames`, `expectSelected`                                                                              |
| `Stepper`     | `list` of `steps`; current has `aria-current="step"`; Back/Next/Finish buttons           | `next`, `previous`, `finish`, `goTo`, `currentStep`, `expectCurrent`, `expectCompleted`                                                                         |
| `Carousel`    | `aria-roledescription="carousel"` region; optional `slides`, `slideItems`, `activeSlide` | `next`, `previous`, `goTo`, `currentSlide`, `expectCurrent`, `pause`, `play`                                                                                    |

Every component accepts `elements`, whether or not the table says so.
- A `Drawer` is open when its panel is visible and in the viewport, so one that has slid off screen
  is closed. `toggle` waits for the drawer to open or close
- `Tabs` reads panel text from the visible `tabpanel`. When a panel holds tabs of its own, use the
  `panel` option to say which panel is meant
- `next` and `previous` on a `Stepper` or `Pagination` wait for the current step or page to change.
  To test a step that refuses to move on, click the button itself:
  `await stepper.nextButton.click()`
- `Combobox.search` only types. It does not wait for the options, so assert on them next

## Component Libraries

The components find things by role and accessible name, as a person using a screen reader does. How
much you configure depends on how your site is built:

| Site built with                                        | What to know                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| MUI, Radix, shadcn/ui                                  | The defaults work for selects, menus and tabs                                                                            |
| Angular Material                                       | The defaults work. Date pickers need a few settings, as below                                                            |
| Bootstrap, GOV.UK                                      | The defaults work. Name the carousel's slides with `slideItems` and `activeSlide`                                        |
| PrimeVue                                               | The defaults work, except that its menu button does not say when the menu is open: see the notes below                   |
| Ant Design                                             | A select draws its options outside its `listbox`: name both, as below                                                    |
| Vuetify                                                | A select has two comboboxes, and menus have no menu roles: name the parts, as below                                      |
| Web Awesome, Shoelace, Fluent UI, other web components | Options, menu items and tabs are not inside the element with the `listbox`, `menu` or `tablist` role: see below          |
| Kendo UI for jQuery                                    | A dropdown list is its own trigger, and a date picker needs its parts named, as below                                    |
| AG Grid and other data grids                           | Say which rows are data, as below. Only the rows on screen exist, so scroll or filter first                              |
| jQuery UI and older libraries                          | Few roles, so name the parts with CSS locators, as below                                                                 |
| Select2, DataTables                                    | The defaults work                                                                                                        |
| flatpickr                                              | Its days have no roles, so `DatePicker` cannot be used. Describe the calendar as a section with its month, year and days |

### Selects, Menus and Tabs

```ts
import { Combobox, CustomSelect, Menu, Tabs } from 'pw-booty-strap/pom';

// Ant Design: the options that people see are not the ones with a role.
const person = new Combobox(page.locator('.ant-select').first(), {
    listbox: () => page.locator('.ant-select-dropdown:visible'),
    options: { jack: (list) => list.locator('.ant-select-item-option', { hasText: 'Jack' }) },
});

// Web Awesome, Shoelace and Fluent UI: the options are beside the listbox, not inside it.
const room = new CustomSelect(page.locator('wa-select'), {
    options: { double: () => page.getByRole('option', { name: 'Double' }) },
});

// The same for the items of a menu.
const actions = new Menu(page.locator('wa-dropdown'), {
    trigger: 'More',
    items: { share: () => page.getByRole('menuitem', { name: 'Share' }) },
});

// For tabs, look in the whole component.
const settings = new Tabs(page.locator('wa-tab-group'), {
    tabList: (root) => root,
    tabs: { general: 'General', advanced: 'Advanced' },
});

// Kendo UI: the whole field is the trigger.
const size = new CustomSelect(page.locator('.k-dropdownlist'), {
    trigger: (field) => field,
    options: { small: 'Small', large: 'Large' },
});

// Vuetify: click the outer combobox of a select.
const language = new CustomSelect(page.getByTestId('language'), {
    trigger: (field) => field.locator('.v-field'),
    options: { english: 'English', welsh: 'Welsh' },
});

// Vuetify: a menu is a plain list, so find its items by text.
const more = new Menu(page.getByRole('main'), {
    trigger: 'More',
    menu: () => page.locator('.v-menu.v-overlay--active'),
    items: { archive: (menu) => menu.getByText('Archive') },
});

// jQuery UI: an autocomplete is a plain text field with a list elsewhere on the page.
const town = new Combobox(page.locator('#town-field'), {
    input: (field) => field.getByRole('textbox'),
    listbox: () => page.locator('.ui-autocomplete'),
    options: { dundee: (list) => list.getByText('Dundee') },
});
```

### Date Pickers

```ts
import { DatePicker } from 'pw-booty-strap/pom';

const month = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

// Angular Material: the heading is "MAY 2030" and a day is "May 9, 2030".
const leaving = new DatePicker(page.getByTestId('leaving'), {
    trigger: 'Open calendar',
    heading: (calendar) => calendar.locator('.mat-calendar-period-button'),
    monthLabel: (date) => month.format(date).toUpperCase(),
    dayName: (date) => day.format(date),
});

// Kendo UI: the calendar is not a dialog.
const delivery = new DatePicker(page.locator('.k-datepicker'), {
    input: (field) => field.getByRole('combobox'),
    trigger: (field) => field.getByRole('button'),
    dialog: () => page.locator('.k-calendar-container'),
    heading: (calendar) => calendar.locator('.k-calendar-nav-fast'),
    previousMonth: 'Previous',
    nextMonth: 'Next',
});

// PrimeVue: the field has the `combobox` role.
const arrival = new DatePicker(page.getByTestId('arrival'), {
    input: (field) => field.getByRole('combobox'),
});
```

Give `pick` a local date, such as `new Date(2026, 11, 24)` for 24 December (months count from 0).
`new Date('2026-12-24')` is midnight in UTC, which is still the 23rd in America.

### Tables with Other Rows

A row of filters, or a total at the end, looks like data. Name the rows that you mean:

```ts
import { Table } from 'pw-booty-strap/pom';

const stock = new Table(page.getByRole('grid'), {
    columns: { product: 'Product', price: 'Price' },
    rows: (grid) => grid.locator('.ag-row'), // AG Grid
});
```

### Common Surprises

- **A switch may be a checkbox.** MUI 5 draws a switch but gives it the `checkbox` role, so use
  `checkbox` instead of `toggleSwitch`
- **A control may not say that it is open.** `open` and `select` wait for `aria-expanded`, which a
  jQuery UI autocomplete and PrimeVue's menu button never set. Open it yourself, then choose:
  `await more.trigger.click()`, then `await more.items.share.click()`
- **A drawing may cover the real checkbox.** Web Awesome does this, and Playwright then says that
  something "intercepts pointer events". Click the label instead, then check the state:
  `await page.getByText('Late arrival').click()`, then `await form.late.expectChecked()`

In two cases, always say where the popup is, with `listbox`, `menu` or `dialog`:
- **The page shows another one.** By default a popup is looked for on the whole page, because most
  libraries put it at the end. A `<select multiple>` elsewhere is a `listbox` too
- **The component is in an iframe.** Popups are looked for in the main page. Start from the frame
  instead: `listbox: () => page.frameLocator('#shop').getByRole('listbox')`

## Sites That Are Not in English

Most components need nothing, because you give them the names yourself. Four of them look for a button by
its usual English name. Say once what your site calls it, and every component uses that, in generated
tests and your own:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    ui: {
        words: {
            next: 'Suivant',
            previous: /précédent|retour/i,
            finish: 'Terminer',
            chooseDate: 'Choisir une date',
            previousMonth: 'Mois précédent',
            nextMonth: 'Mois suivant',
        },
    },
});
```

A text is the exact name, and a pattern matches part of it. A name that you give to one component goes
before these.

| Word                         | Used by                             | Without it                                                       |
| ---------------------------- | ----------------------------------- | ---------------------------------------------------------------- |
| `previous`, `next`           | `Stepper`, `Carousel`, `Pagination` | "Back" or "Previous", "Next"                                     |
| `finish`                     | `Stepper`                           | "Finish"                                                         |
| `first`, `last`              | `Pagination`                        | "First", "Last"                                                  |
| `chooseDate`                 | `DatePicker`                        | "Choose date"                                                    |
| `previousMonth`, `nextMonth` | `DatePicker`                        | "Previous month", "Next month"                                   |
| `rotation`, `rotatingLabel`  | `Carousel`                          | "Slide show" or "Rotation", and "Stop" or "Pause" while it moves |

**Months need no setting.** `DatePicker` reads the language that the page declares, as in
`<html lang="fr">`, and also understands English. It knows full names, such as "février 2020" and
"2020年2月". For short names, or a calendar that is not Gregorian, give it a
[`monthLabel`](#date-pickers). Thai calendars with Buddhist years work as they are.

This is tested on pages in French, Arabic (right to left) and Japanese. A config has one set of words, so
for a site in several languages, run the tests of each with a config of its own.

## Examples

```ts
import { Drawer, Tabs } from 'pw-booty-strap/pom';

const settings = new Tabs(page.getByTestId('settings'), {
    tabs: { profile: 'Profile', billing: 'Billing' },
});
await settings.select('billing');
await settings.expectPanelText('Payment method');

const nav = new Drawer(page.getByRole('dialog', { name: 'Navigation' }), {
    trigger: 'Open menu',
    closeButton: 'Close',
    side: 'left',
});
await nav.open();
await nav.expectSide();
await nav.closeWithEscape();
await nav.expectFocusReturned();
```

### Rows and Cells of a Table

```ts
import { Table } from 'pw-booty-strap/pom';

const basket = new Table(page.getByRole('table'), {
    columns: { product: 'Product', quantity: 'Quantity' },
});

const apples = await basket.rowWhere('product', 'Apple'); // the row, wherever it is sorted
await apples.expectText('3');
await apples.cell(1).expectText('3'); // a cell of that row, counted from 0

const first = await basket.cell(0, 'quantity'); // the first data row, by column name
await first.expectText('3');
```

### Carousels with Clones or a Sliding Track

By default the current slide is the visible one. Two options cover the carousels where that is not
enough:

```ts
import { Carousel } from 'pw-booty-strap/pom';

const featured = new Carousel(page.getByRole('region', { name: 'Featured' }), {
    // Loops that add copies of slides: leave the copies out.
    slideItems: (root) => root.locator('[aria-roledescription="slide"]:not([data-clone])'),
    // Tracks that move sideways, where every slide stays visible: say which is current.
    activeSlide: (root) => root.locator('[data-active]'),
    slides: { intro: '1 of 3', pricing: '2 of 3' },
});
await featured.goTo('pricing');
await featured.expectCurrent('pricing');
```

Named slides only match inside `slideItems`. A slide given as a locator is used as written, so
exclude clones in it as well: some libraries even copy the `id`.

Replace `[data-clone]` and `[data-active]` with whatever your carousel puts on those slides: for
example `.swiper-slide-active` in Swiper, or `.slick-cloned` and `.slick-current` in Slick. With
`activeSlide`:
- `expectCurrent` proves which slide is marked as current, not where it sits on the screen
- `next`, `previous` and `goTo` first wait for running CSS transitions to end (up to 2 seconds),
  because these libraries ignore clicks while they move
- A loop that rests on a clone needs a marker that also matches the real slide. Swiper 8 and
  earlier have one: `.swiper-slide-active, .swiper-slide-duplicate-active`
- `currentIndex` is a position in the document. Loops that reorder their slides, as Swiper's
  does, change it, so assert on names with `currentSlide` or `expectCurrent` there. For the same reason,
  their pickers need `aria-controls` for `goTo` to choose the right tab

### Build Your Own with `elements`

`elements` is the generic building block components use. It creates typed, named wrappers from raw
locators or root-scoped resolver functions, so the same pattern works for any future component:

```ts
import { createElementMap } from 'pw-booty-strap/pom';

const accordion = createElementMap(root, {
    trigger: (scope) => scope.getByRole('button', { name: 'Details' }),
    panel: (scope) => scope.getByTestId('details-panel'),
});

await accordion.elements.trigger.click();
await accordion.elements.panel.expectVisible();
```

## Element Wrappers

The wrappers the components use are exported too: `DisclosureButton`, `MenuItem`,
`TextInput`, `Checkbox`, `Radio`, `Switch` (these three share `Checkable`), `Option`, `Row`, `Tab` and
`TreeItem` (these four share `Selectable`), `Link`, `Cell`, `ColumnHeader`, `ProgressBar`, `Slider`
and `GridCell`. The underlying
`createRoleMap` builds the same typed maps for your own components. A `Switch` changes state with
`check`, `uncheck` or `toggle`.

`TextInput` looked up by name finds text, password, search and number inputs. `Slider` also works
with a native `<input type="range">`, and `ProgressBar` with a native `<progress>`. In `elements`, a
bare name is not enough, because it does not say what to look for: write `link('Help')` (see
[Parts of a Page](page-objects.md#parts-of-a-page)).

## Types Without Importing Them

You rarely need to import a type. Names are inferred from what you write, a misspelt one is an
error, and TypeScript can give you the type of anything you already have:

| To get the type of                   | Write                                     |
| ------------------------------------ | ----------------------------------------- |
| A component or section of a page     | `ShopPage['basket']`                      |
| The options of a component           | `ConstructorParameters<typeof Dialog>[1]` |
| What one of your functions returns   | `ReturnType<typeof basketDialog>`         |
| A configuration, to extend its class | `Dialog<typeof CONFIRM>`                  |

A helper that takes part of a page, for example:

```ts
async function checkOut(basket: ShopPage['basket']): Promise<void> {
    await basket.elements.checkout.click();
}
```

To extend a component, write its configuration as a constant and use `typeof`, as `ConfirmDialog`
does [above](#dialog). Give a function in such a constant a typed parameter,
`(root: Locator) => …`, because it is written outside the component. In the
[examples](examples.md#page-objects), see `BasketDialog.ts` and `checkout.spec.ts`.
