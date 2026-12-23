import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { DatePicker } from '../../../src/pom/organisms/date-picker/index.ts';

/** A compact APG-like date picker: month grid, previous/next buttons, select writes and closes. */
const HTML = `
<div id="picker">
  <label for="date">Date</label>
  <input id="date" type="text" />
  <button type="button" id="choose">Choose date</button>
</div>
<div role="dialog" aria-modal="true" aria-label="Choose date" id="dlg" hidden>
  <button type="button" id="py" aria-label="previous year">&laquo;</button>
  <button type="button" id="pm" aria-label="previous month">&lsaquo;</button>
  <h2 id="label" aria-live="polite"></h2>
  <button type="button" id="nm" aria-label="next month">&rsaquo;</button>
  <button type="button" id="ny" aria-label="next year">&raquo;</button>
  <table role="grid" aria-labelledby="label"><tbody id="body"></tbody></table>
</div>
<script>
  const names = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  let view = new Date(2020, 1, 1);
  let selected = null;
  const dlg = document.getElementById('dlg');
  const input = document.getElementById('date');
  function render() {
    document.getElementById('label').textContent = names[view.getMonth()] + ' ' + view.getFullYear();
    const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const lead = view.getDay();
    let html = '<tr>';
    for (let i = 0; i < lead; i++) html += '<td role="gridcell"></td>';
    for (let d = 1; d <= days; d++) {
      if ((lead + d - 1) % 7 === 0 && d > 1) html += '</tr><tr>';
      const on = selected && selected.getTime() === new Date(view.getFullYear(), view.getMonth(), d).getTime();
      html += '<td role="gridcell" tabindex="-1" data-day="' + d + '"' + (on ? ' aria-selected="true"' : '') + '>' + d + '</td>';
    }
    document.getElementById('body').innerHTML = html + '</tr>';
  }
  function move(months) { view = new Date(view.getFullYear(), view.getMonth() + months, 1); render(); }
  document.getElementById('choose').onclick = () => { dlg.hidden = false; render(); };
  document.getElementById('pm').onclick = () => move(-1);
  document.getElementById('nm').onclick = () => move(1);
  document.getElementById('py').onclick = () => move(-12);
  document.getElementById('ny').onclick = () => move(12);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dlg.hidden = true; });
  document.getElementById('body').onclick = (e) => {
    const day = e.target.dataset.day;
    if (!day) return;
    selected = new Date(view.getFullYear(), view.getMonth(), Number(day));
    input.value = (selected.getMonth() + 1) + '/' + day + '/' + selected.getFullYear();
    render();
    dlg.hidden = true;
  };
</script>`;

test.describe('date picker component', () => {
    test('picks a day in a calendar that is a plain table', async ({ page }) => {
        const plain = HTML.replace('<table role="grid"', '<table').replaceAll(
            ' role="gridcell"',
            '',
        );
        await page.setContent(plain);
        const picker = new DatePicker(page.locator('#picker'), {
            grid: () => page.getByRole('dialog').locator('table'),
        });

        await picker.pick(new Date(2020, 3, 14));
        await expect(picker.locators.input).not.toHaveValue('');
    });

    test('picks the day of the month on screen, not the same day of the next one', async ({
        page,
    }) => {
        // Many calendars fill the first and last weeks with days of the neighbouring months.
        const filled = HTML.replace(
            `html += '<td role="gridcell"></td>';`,
            `html += '<td role="gridcell">' + new Date(view.getFullYear(), view.getMonth(), 1 - lead + i).getDate() + '</td>';`,
        ).replace(
            `innerHTML = html + '</tr>'`,
            `innerHTML = html + Array.from({ length: 14 }, (_, i) => '<td role="gridcell">' + (i + 1) + '</td>').join('') + '</tr>'`,
        );
        await page.setContent(filled);
        const picker = new DatePicker(page.locator('#picker'));

        // April 2020 begins after 29, 30 and 31 March, and ends before 1 to 14 May.
        await picker.pick(new Date(2020, 3, 30));
        await picker.expectValue('4/30/2020');
        await picker.pick(new Date(2020, 3, 9));
        await picker.expectValue('4/9/2020');
    });

    test('does not guess between two months shown side by side', async ({ page }) => {
        await page.setContent(
            HTML.replace(
                '</table>',
                '</table><table role="grid"><tbody><tr><td role="gridcell">20</td></tr></tbody></table>',
            ),
        );
        const picker = new DatePicker(page.locator('#picker'));

        await expect(picker.pick(new Date(2020, 1, 20))).rejects.toThrow('strict mode violation');
    });

    test('follows a heading whose month and year are separate elements', async ({ page }) => {
        // As in PrimeVue. The text on screen has a space, but the text in the document has none. The
        // calendar also changes a moment after the click.
        const split = HTML.replace(
            `document.getElementById('label').textContent = names[view.getMonth()] + ' ' + view.getFullYear();`,
            `document.getElementById('label').innerHTML = '<div>' + names[view.getMonth()] + '</div><div>' + view.getFullYear() + '</div>';`,
        ).replace('render(); }', 'setTimeout(render, 100); }');
        await page.setContent(split);
        const picker = new DatePicker(page.locator('#picker'));

        await picker.open();
        expect(await picker.displayedMonth()).toBe('February 2020');
        await picker.nextMonthView();
        expect(await picker.displayedMonth()).toBe('March 2020');
        await picker.pick(new Date(2020, 5, 9));
        await picker.expectValue('6/9/2020');
    });

    test('reads a heading with a non-breaking space, as jQuery UI writes it', async ({ page }) => {
        await page.setContent(HTML.replace("+ ' ' + view", "+ '\\u00a0' + view"));
        const picker = new DatePicker(page.locator('#picker'));

        await picker.open();
        expect(await picker.displayedMonth()).toBe('February 2020');
        await picker.pick(new Date(2020, 3, 14));
        await expect(picker.locators.input).not.toHaveValue('');
    });

    test('opens, closes with Escape and fills the input', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), {
            previousYear: 'previous year',
            nextYear: 'next year',
        });

        await picker.expectClosed();
        await picker.open();
        expect(await picker.isOpen()).toBe(true);
        expect(await picker.displayedMonth()).toBe('February 2020');
        await picker.close();
        await picker.expectClosed();
        await picker.fill('1/2/2021');
        await picker.expectValue('1/2/2021');
    });

    test('works with no configuration, or with names given as patterns', async ({ page }) => {
        await page.setContent(HTML);
        const plain = new DatePicker(page.locator('#picker'));
        await plain.pick(new Date(2020, 1, 3));
        await plain.expectValue('2/3/2020');

        const picker = new DatePicker(page.locator('#picker'), {
            trigger: /choose/iu,
            dialog: /date$/iu,
            previousMonth: /previous month/u,
        });
        await picker.open();
        await picker.previousMonthView();
        expect(await picker.displayedMonth()).toBe('January 2020');
        await picker.close();
        await picker.close();
        await picker.expectClosed();
    });

    test('does not report a missing date picker as closed', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#missing'));
        await expect(picker.expectClosed({ timeout: 200 })).rejects.toThrow(
            /DatePicker is not on the page/u,
        );
    });

    test('moves between months and years', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), {
            previousYear: 'previous year',
            nextYear: 'next year',
        });

        await picker.open();
        await picker.nextMonthView();
        await picker.expectOpen();
        expect(await picker.displayedMonth()).toBe('March 2020');
        await picker.previousMonthView();
        await picker.nextYearView();
        expect(await picker.displayedMonth()).toBe('February 2021');
        await picker.previousYearView();
        await picker.previousYearView();
        expect(await picker.displayedMonth()).toBe('February 2019');
        await expect(picker.locators.nextYearButton ?? page.locator('#none')).toBeVisible();
    });

    test('picks dates forwards, backwards and across a year boundary', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), {});

        await picker.pick(new Date(2020, 4, 15));
        await picker.expectClosed();
        await picker.expectValue('5/15/2020');

        await picker.pick(new Date(2019, 11, 31));
        await picker.expectValue('12/31/2019');

        await picker.pick(new Date(2021, 0, 1));
        await picker.expectValue('1/1/2021');

        await picker.pick(new Date(2021, 0, 20));
        await picker.expectValue('1/20/2021');
        await picker.open();
        await expect(
            picker.grid.locator.getByRole('gridcell', { name: '20', exact: true }),
        ).toHaveAttribute('aria-selected', 'true');
    });

    test('supports custom month labels and day names', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), {
            monthLabel: (date) =>
                `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][date.getMonth()] ?? ''} ${String(date.getFullYear())}`,
            dayName: (date) => new RegExp(`^${String(date.getDate())}$`),
        });

        await picker.pick(new Date(2020, 2, 3));
        await picker.expectValue('3/3/2020');
    });

    test('keeps the dialog open when it does not close on select', async ({ page }) => {
        await page.setContent(HTML);
        await page.addScriptTag({
            content: `document.getElementById('body').addEventListener('click', () => {
                setTimeout(() => { document.getElementById('dlg').hidden = false; });
            });`,
        });
        const picker = new DatePicker(page.locator('#picker'), { closesOnSelect: false });

        await picker.pick(new Date(2020, 1, 10));
        await picker.expectOpen();
    });

    test('pick throws when the heading is unrecognised', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), { monthLabel: () => 'nope' });

        await expect(picker.pick(new Date(2020, 1, 1))).rejects.toThrow(/not within/);
    });

    test('year buttons require configuration', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), {});

        await expect(picker.nextYearView()).rejects.toThrow(/no nextYear button/);
    });

    test('infers unannotated resolvers and exposes typed elements', async ({ page }) => {
        await page.setContent(HTML);
        const picker = new DatePicker(page.locator('#picker'), {
            heading: (scope) => scope.page().locator('#label'),
            elements: {
                choose: button((scope) => scope.locator('#choose')),
                field: (scope) => scope.locator('#date'),
            },
        });

        await picker.elements.choose.click();
        await picker.expectOpen();
        await picker.heading.expectText('February 2020');
        await picker.elements.field.expectVisible();
        await expect(picker.locators.choose).toBeVisible();
        await expect(picker.locators.field).toBeVisible();
    });

    test('rejects duplicate locator names', ({ page }) => {
        const root = page.locator('body');
        expect(() => new DatePicker(root, { elements: { triggerButton: root } })).toThrow(
            /triggerButton/,
        );
        expect(() => new DatePicker(root, { elements: { grid: root } })).toThrow(/grid/);
    });

    test('types are enforced at compile time', ({ page }) => {
        const root = page.locator('body');
        // @ts-expect-error -- a declared elements map must be supplied
        const missing = new DatePicker<{ elements: { ok: ElementDescriptor<Button> } }>(root, {});
        expect(missing).toBeDefined();
    });
});

test.describe('date picker with year buttons', () => {
    test('steps by year before stepping by month, in both directions', async ({ page }) => {
        await page.setContent(HTML);
        await page.evaluate(
            `window.clicks = []; document.getElementById('dlg').addEventListener('click', (e) => { if (e.target.id) window.clicks.push(e.target.id); }, true);`,
        );
        const picker = new DatePicker(page.locator('#picker'), {
            previousYear: 'previous year',
            nextYear: 'next year',
        });

        await picker.pick(new Date(2030, 3, 5));
        await picker.expectValue('4/5/2030');
        expect(await page.evaluate('window.clicks.splice(0)')).toEqual([
            ...Array<string>(10).fill('ny'),
            'nm',
            'nm',
        ]);

        await picker.pick(new Date(2028, 2, 5));
        await picker.expectValue('3/5/2028');
        expect(await page.evaluate('window.clicks.splice(0)')).toEqual(['py', 'py', 'pm']);
    });
});
