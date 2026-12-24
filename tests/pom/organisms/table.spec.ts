import { expect, test, type Locator } from '@playwright/test';
import { Table } from '../../../src/pom/organisms/table/index.ts';

/** Builds a sortable native table; clicking a sortable header button cycles `aria-sort`. */
function tableHtml(): string {
    return `
<table id="t">
  <thead><tr>
    <th scope="col" aria-sort="none"><button>Name</button></th>
    <th scope="col" aria-sort="none"><button>Price</button></th>
    <th scope="col">Stock</th>
  </tr></thead>
  <tbody>
    <tr><th scope="row">Bolt</th><td>9</td><td>In stock</td></tr>
    <tr><th scope="row">Anvil</th><td>40</td><td>Low</td></tr>
    <tr><th scope="row">Cog</th><td>4</td><td>In stock</td></tr>
  </tbody>
</table>
<script>
  const body = document.querySelector('tbody');
  for (const [i, th] of [...document.querySelectorAll('th[aria-sort]')].entries()) {
    th.querySelector('button').addEventListener('click', () => {
      const dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
      for (const other of document.querySelectorAll('th[aria-sort]')) other.setAttribute('aria-sort', 'none');
      th.setAttribute('aria-sort', dir);
      const rows = [...body.rows];
      const key = (r) => r.cells[i].textContent;
      rows.sort((a, b) => (i === 1 ? key(a) - key(b) : key(a).localeCompare(key(b))));
      if (dir === 'descending') rows.reverse();
      body.append(...rows);
    });
  }
</script>`;
}

/** Builds a div-based grid with explicit `aria-colindex` values and reversed DOM order. */
function gridHtml(): string {
    return `
<div role="grid" id="g">
  <div role="row"><span role="columnheader" aria-colindex="1">Name</span><span role="columnheader" aria-colindex="2">City</span></div>
  <div role="row"><span role="gridcell" aria-colindex="1">Ada</span><span role="gridcell" aria-colindex="2">London</span></div>
  <div role="row"><span role="gridcell" aria-colindex="1">Grace</span><span role="gridcell" aria-colindex="2">New York</span></div>
</div>`;
}

/** Builds a grid that renders only logical columns 2 and 4 (sparse `aria-colindex`). */
function sparseGridHtml(): string {
    return `
<div role="grid" id="s">
  <div role="row"><span role="columnheader" aria-colindex="2">Name</span><span role="columnheader" aria-colindex="4">City</span></div>
  <div role="row"><span role="gridcell" aria-colindex="2">Ada</span><span role="gridcell" aria-colindex="4">London</span></div>
  <div role="row"><span role="gridcell" aria-colindex="2">Grace</span><span role="gridcell" aria-colindex="4">New York</span></div>
</div>`;
}

function create(root: Locator): Table<{
    columns: { name: string; price: string; stock: string };
}> {
    return new Table(root, { columns: { name: 'Name', price: 'Price', stock: 'Stock' } });
}

test.describe('table component', () => {
    test('counts data rows and reads cells by typed column', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        await table.expectRowCount(3);
        expect(await table.rowCount()).toBe(3);
        await table.expectColumnTexts('name', ['Bolt', 'Anvil', 'Cog']);
        await table.expectColumnTexts('price', ['9', '40', '4']);
        await (await table.cell(1, 'stock')).expectText('Low');
        await table.row(2).cell(0).expectText('Cog');
    });

    test('finds a row by column text', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        expect(await (await table.rowWhere('name', 'Anvil')).cellTexts()).toEqual([
            'Anvil',
            '40',
            'Low',
        ]);
        await (await table.rowWhere('stock', /^Low/)).expectText(/Anvil/);
        const missing = await table.rowWhere('name', 'Nope');
        await expect(missing.expectVisible({ timeout: 200 })).rejects.toThrow();
        const partial = await table.rowWhere('name', 'Anv');
        await expect(partial.expectVisible({ timeout: 200 })).rejects.toThrow();
        const folded = await table.rowWhere('name', 'anvil');
        await expect(folded.expectVisible({ timeout: 200 })).rejects.toThrow();
    });

    test('keeps a found row on its content after a re-sort', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        const anvil = await table.rowWhere('name', 'Anvil');
        await anvil.expectText(/40/);
        await table.sortBy('name', 'ascending');
        await table.sortBy('price', 'descending');
        await anvil.cell(0).expectExactText('Anvil');
        await anvil.cell(1).expectExactText('40');
    });

    test('finds a row that loads late, and refuses to choose between several', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        const late = await table.rowWhere('name', 'Late (new)');
        await page.evaluate(`setTimeout(() => document.querySelector('tbody').insertAdjacentHTML(
            'beforeend', '<tr><th scope="row">\\n  Late   (new)\\n</th><td>1</td><td>Low</td></tr>'), 200)`);
        await late.cell(1).expectExactText('1');
        const low = await table.rowWhere('stock', /low/i);
        await expect(low.expectVisible({ timeout: 200 })).rejects.toThrow(/strict mode violation/);
    });

    test('reads column spans, nested tables and markup in cells', async ({ page }) => {
        await page.setContent(`
<table id="t">
  <thead><tr><th>Name</th><th>Price</th><th>Stock</th></tr></thead>
  <tbody>
    <tr><td><span>Bolt</span> <b>M4</b></td><td>9</td><td>Low</td></tr>
    <tr><td colspan="2">Anvil</td><td>40</td></tr>
    <tr><td>Kit</td><td><table><tbody><tr><td>a</td><td>b</td><td>c</td></tr></tbody></table></td><td>Out</td></tr>
  </tbody>
</table>`);
        const table = create(page.locator('#t'));
        // The nested table's row is a data row too.
        await table.expectColumnTexts('name', ['Bolt M4', 'Anvil', 'Kit', 'a']);
        const names = await table.columnTexts('name');
        const prices = await table.columnTexts('price');
        const perRow = await Promise.all(
            names.map(async (_name, index) =>
                (await (await table.cell(index, 'price')).text()).trim(),
            ),
        );
        expect(prices).toEqual(perRow);
        await (await table.rowWhere('name', 'Bolt M4')).cell(1).expectExactText('9');
    });

    test('reads the right column when an earlier one is not displayed', async ({ page }) => {
        for (const style of ['display: none', '']) {
            await page.setContent(`<table id="t">
                <thead><tr><th style="${style}">Order</th><th>Status</th><th>Refund</th></tr></thead>
                <tbody><tr><td style="${style}">7</td><td>Failed</td><td>Paid</td></tr></tbody></table>`);
            const table = new Table(page.locator('#t'), { columns: { status: 'Status' } });
            await table.expectColumnTexts('status', ['Failed']);
            await (await table.cell(0, 'status')).expectExactText('Failed');
            await (await table.rowWhere('status', 'Failed')).expectVisible();
            await expect((await table.rowWhere('status', 'Paid')).locator).toHaveCount(0);
        }
    });

    test('counts a column that only assistive technology cannot see', async ({ page }) => {
        const tick = '<input type="checkbox">';
        const heads = [
            '<th aria-hidden="true"></th>',
            '<th style="visibility: hidden">Select</th>',
            '<td></td>',
        ];
        for (const head of heads) {
            for (const cell of [`<td>${tick}</td>`, `<td aria-hidden="true">${tick}</td>`]) {
                await page.setContent(`<table id="t">
                    <thead><tr>${head}<th scope="col">Name</th><th scope="col">Price</th></tr></thead>
                    <tbody><tr>${cell}<td>Bolt</td><td>9</td></tr></tbody></table>`);
                const table = new Table(page.locator('#t'), { columns: { name: 'Name' } });
                await table.expectColumnTexts('name', ['Bolt']);
                await (await table.cell(0, 'name')).expectExactText('Bolt');
                await (await table.rowWhere('name', 'Bolt')).cell(2).expectExactText('9');
            }
        }
    });

    test('counts only cells before a header, also when headers are wrapped', async ({ page }) => {
        await page.setContent(`<div role="table" id="t">
            <div role="row"><div><span role="columnheader" style="display: contents"><b>Name</b></span><i>|</i></div>
                <div><span role="columnheader">Price</span></div></div>
            <div role="row"><span role="cell">Bolt</span><span role="cell">9</span></div></div>`);
        const table = new Table(page.locator('#t'), { columns: { price: 'Price' } });
        await table.expectColumnTexts('price', ['9']);
    });

    test('keeps the cells of a nested table out of the outer row', async ({ page }) => {
        const inner = '<table><tbody><tr><td>x</td><td>y</td></tr></tbody></table>';
        const outer = `<table id="t"><thead><tr><th>Order</th><th>Items</th><th>Status</th></tr></thead>
            <tbody><tr class="order"><td>1</td><td>${inner}</td><td>Sent</td></tr></tbody></table>`;
        // The second page puts the whole table in a cell of a layout table.
        for (const html of [outer, `<table><tbody><tr><td>${outer}</td></tr></tbody></table>`]) {
            await page.setContent(html);
            const table = new Table(page.locator('#t'), {
                columns: { status: 'Status' },
                rows: page.locator('.order'),
            });
            await table.expectColumnTexts('status', ['Sent']);
            await (await table.cell(0, 'status')).expectExactText('Sent');
            await (await table.rowWhere('status', 'Sent')).expectVisible();
            expect(await table.row(0).cellTexts()).toHaveLength(3);
        }
    });

    test('retries past placeholder rows that span the columns', async ({ page }) => {
        await page.setContent(`<table id="t"><thead><tr><th>Name</th><th>Price</th></tr></thead>
            <tbody>${'<tr><td colspan="2">...</td></tr>'.repeat(3)}</tbody></table>`);
        const table = new Table(page.locator('#t'), { columns: { price: 'Price' } });
        await page.evaluate(`setTimeout(() => { document.querySelector('tbody').innerHTML =
            '<tr><td>Bolt</td><td>9</td></tr>'; }, 300)`);
        await table.expectColumnTexts('price', ['9'], { timeout: 4000 });
        await expect(table.expectColumnTexts('price', ['8'], { timeout: 200 })).rejects.toThrow();
    });

    test('finds rows by logical column when the columns are sparse and unordered', async ({
        page,
    }) => {
        await page.setContent(sparseGridHtml());
        const table = new Table(page.locator('#s'), { columns: { name: /^Nam/, city: 'City' } });
        const grace = await table.rowWhere('city', 'New York');
        await grace.cell(0).expectExactText('Grace');
        await (await table.rowWhere('name', /^Ad/)).cell(1).expectExactText('London');
    });

    test('waits for a cell that a row does not have yet', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        await page.evaluate(`document.querySelector('tbody tr td').remove();
            document.querySelector('tbody tr td').remove();
            setTimeout(() => document.querySelector('tbody tr').insertAdjacentHTML(
                'beforeend', '<td>9</td><td>Late</td>'), 200)`);
        expect(await table.columnTexts('stock')).toEqual(['Late', 'Low', 'In stock']);
    });

    test('does not treat a missing table as empty', async ({ page }) => {
        await page.setContent('<div id="box"></div>');
        for (const id of ['#gone', '#box']) {
            const table = create(page.locator(id));
            await expect(table.expectEmpty({ timeout: 200 })).rejects.toThrow(
                /Table is not on the page/,
            );
            await expect(table.expectRowCount(0, { timeout: 200 })).rejects.toThrow(
                /Table is not on the page/,
            );
            await expect(table.expectSortedBy('price', 'none', { timeout: 200 })).rejects.toThrow();
        }
    });

    test('does not count a header row as data, whatever it holds', async ({ page }) => {
        await page.setContent(`
<table id="t"><thead><tr><th>Name</th></tr><tr><td><input aria-label="Filter"></td></tr></thead>
<tbody></tbody></table>`);
        const table = new Table(page.locator('#t'), { columns: { name: 'Name' } });
        await table.expectEmpty();
        await page.setContent('<table id="t"><thead><tr><th>Name</th></tr></thead></table>');
        await table.expectEmpty();
    });

    test('reads a column of a large table', async ({ page }) => {
        const row = `<tr>${'<td>x</td>'.repeat(8)}</tr>`;
        await page.setContent(`<table id="t"><thead><tr>${'<th>H</th>'.repeat(7)}<th>Last</th></tr></thead>
<tbody>${row.repeat(1500)}</tbody></table>`);
        const table = new Table(page.locator('#t'), { columns: { last: 'Last' } });
        expect(await table.columnTexts('last')).toHaveLength(1500);
    });

    test('accepts a container of an empty table as its root', async ({ page }) => {
        await page.setContent(
            '<div id="box"><table><thead><tr><th scope="col">Name</th></tr></thead></table></div>',
        );
        const table = new Table(page.locator('#box'), { columns: { name: 'Name' } });
        await table.expectEmpty();
        await table.expectColumnTexts('name', []);
    });

    test('takes the data rows from `rows` when the table has others', async ({ page }) => {
        await page.setContent(`<table>
            <thead><tr><th>Name</th><th>Price</th></tr></thead>
            <tbody class="data"><tr><td>Pear</td><td>4</td></tr><tr><td>Fig</td><td>9</td></tr></tbody>
            <tfoot><tr><td>Total</td><td>13</td></tr></tfoot>
        </table>`);
        const columns = { name: 'Name', price: 'Price' } as const;
        const all = new Table(page.getByRole('table'), { columns });
        const data = new Table(page.getByRole('table'), {
            columns,
            rows: (table) => table.locator('.data').getByRole('row'),
        });

        await all.expectRowCount(3);
        await data.expectRowCount(2);
        await data.expectColumnTexts('price', ['4', '9']);
        await (await data.rowWhere('name', 'Fig')).expectVisible();
        await expect(data.locators.rows).toHaveCount(2);
    });

    test('sorts by a header that has a filter field in the middle', async ({ page }) => {
        await page.setContent(`<div role="table"><div role="row">
            <div role="columnheader" aria-sort="none" style="width: 200px; padding: 20px 0">
                Name <input aria-label="Filter by name" style="display: block; width: 100%">
            </div>
        </div></div><script>
            const header = document.querySelector('[role=columnheader]');
            header.onclick = (event) => {
                if (event.target.tagName === 'INPUT') { return; }
                const ascending = header.getAttribute('aria-sort') === 'ascending';
                header.setAttribute('aria-sort', ascending ? 'descending' : 'ascending');
            };
        </script>`);
        const table = new Table(page.getByRole('table'), {
            columns: { name: (root) => root.getByRole('columnheader') },
        });

        await table.sortBy('name', 'descending');
        await table.expectSortedBy('name', 'descending');
    });

    test('sorts by a column and asserts the direction', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        await table.expectSortedBy('price', 'none');
        await table.sortBy('price', 'descending');
        await table.expectSortedBy('price', 'descending');
        await table.expectColumnTexts('price', ['40', '9', '4']);
        await table.sortBy('name', 'ascending');
        await table.expectColumnTexts('name', ['Anvil', 'Bolt', 'Cog']);
        await table.expectSortedBy('price', 'none');
        await table.columns.name.expectSorted('ascending');
        await expect(table.locators.nameColumn).toHaveAttribute('aria-sort', 'ascending');
    });

    test('expects an empty table', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = create(page.locator('#t'));
        await page.setContent(tableHtml().replace(/<tr><th scope="row">.*<\/tr>\n/g, ''));
        await table.expectEmpty();
        await expect(table.expectRowCount(2)).rejects.toThrow();
    });

    test('supports role="grid" with aria-colindex', async ({ page }) => {
        await page.setContent(gridHtml());
        const table = new Table(page.locator('#g'), { columns: { name: 'Name', city: 'City' } });
        await table.expectRowCount(2);
        await table.expectColumnTexts('city', ['London', 'New York']);
        await (await table.cell(1, 'name')).expectText('Grace');
    });

    test('resolves sparse aria-colindex by logical column, not ordinal', async ({ page }) => {
        await page.setContent(sparseGridHtml());
        const table = new Table(page.locator('#s'), { columns: { name: 'Name', city: 'City' } });
        await table.expectColumnTexts('name', ['Ada', 'Grace']);
        await table.expectColumnTexts('city', ['London', 'New York']);
        await (await table.cell(0, 'name')).expectText('Ada');
        await (await table.cell(1, 'city')).expectText('New York');
        expect(await (await table.rowWhere('city', 'London')).cellTexts()).toEqual([
            'Ada',
            'London',
        ]);
    });

    test('exposes extra elements with an unannotated resolver', async ({ page }) => {
        await page.setContent(tableHtml());
        const table = new Table(page.locator('#t'), {
            columns: { name: 'Name' },
            elements: { first: (root) => root.getByRole('row').nth(1) },
        });
        await table.elements.first.expectText(/Bolt/);
    });
});

export type TTypedColumnLocator = Table<{ columns: { name: string } }>['locators']['nameColumn'];

// @ts-expect-error price was not configured
export type TUnavailableColumn = Table<{ columns: { name: string } }>['columns']['price'];
export function missingColumns(root: Locator): unknown {
    // @ts-expect-error columns is required
    return new Table(root, {});
}
export function unknownColumn(table: Table<{ columns: { name: string } }>): unknown {
    // @ts-expect-error price was not configured
    return table.sortBy('price', 'ascending');
}
