import { expect, test } from '@playwright/test';
import {
    Cell,
    Checkbox,
    ColumnHeader,
    GridCell,
    Link,
    MenuItem,
    Option,
    Row,
    Slider,
    Switch,
    Tab,
    TextInput,
    TreeItem,
} from '../../../src/pom/index.ts';

const TABLE_HTML = `
<table>
  <thead><tr id="head"><th id="name" scope="col" aria-sort="none"><button>Name</button></th><th>Role</th></tr></thead>
  <tbody>
    <tr id="r1" aria-selected="true"><th scope="row">Ada</th><td>  Engineer </td></tr>
    <tr id="r2"><th scope="row">Grace</th><td id="c2">Admiral</td></tr>
  </tbody>
</table>`;

test.describe('Row', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(TABLE_HTML);
    });

    test('reports and asserts selection', async ({ page }) => {
        const ada = new Row(page.locator('#r1'));
        const grace = new Row(page.locator('#r2'));
        expect(await ada.isSelected()).toBe(true);
        expect(await grace.isSelected()).toBe(false);
        await ada.expectSelected();
        await grace.expectNotSelected();
        await expect(grace.expectSelected()).rejects.toThrow(/toHaveAttribute/);
    });

    test('reads trimmed cell texts and wraps cells', async ({ page }) => {
        const ada = new Row(page.locator('#r1'));
        expect(await ada.cellTexts()).toEqual(['Ada', 'Engineer']);
        expect(await new Row(page.locator('#head')).cellTexts()).toEqual(['Name', 'Role']);
        await ada.cell(1).expectText('Engineer');
        expect(ada.cell(0)).toBeInstanceOf(Cell);
    });
});

test.describe('Cell', () => {
    test('reports its column position', async ({ page }) => {
        await page.setContent(`${TABLE_HTML}
<div role="grid"><div role="row"><div id="g" role="gridcell" aria-colindex="4">x</div></div></div>`);
        expect(await new Cell(page.locator('#c2')).columnIndex()).toBe(2);
        expect(await new Cell(page.locator('#g')).columnIndex()).toBe(4);
    });
});

test.describe('ColumnHeader', () => {
    const sortHtml = `
<table><tr>
  <th id="n" scope="col" aria-sort="none"><button id="b">Name</button></th>
  <th id="p" scope="col">Plain</th>
</tr></table>
<script>
  const order = ['ascending', 'descending'];
  document.getElementById('b').addEventListener('click', () => {
    const th = document.getElementById('n');
    const i = order.indexOf(th.getAttribute('aria-sort'));
    th.setAttribute('aria-sort', order[(i + 1) % order.length]);
  });
</script>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(sortHtml);
    });

    test('reads and asserts sort direction', async ({ page }) => {
        const name = new ColumnHeader(page.locator('#n'));
        const plain = new ColumnHeader(page.locator('#p'));
        expect(await name.sortDirection()).toBe('none');
        expect(await plain.sortDirection()).toBe('none');
        await plain.expectSorted('none');
        await name.expectSorted('none');
        await expect(name.expectSorted('ascending')).rejects.toThrow(/toHaveAttribute/);
    });

    test('sortBy clicks the inner button until the direction is reached', async ({ page }) => {
        const name = new ColumnHeader(page.locator('#n'));
        await name.sortBy('descending');
        await name.expectSorted('descending');
        await name.sortBy('descending');
        await name.sortBy('ascending');
        expect(await name.sortDirection()).toBe('ascending');
    });

    test('sortBy throws a clear error when the direction is unreachable', async ({ page }) => {
        const plain = new ColumnHeader(page.locator('#p'));
        await expect(plain.sortBy('ascending', 2)).rejects.toThrow(
            /did not reach aria-sort="ascending": it stayed "none" after a click/,
        );
    });

    test('sortBy waits for a slow sort instead of clicking again', async ({ page }) => {
        await page.setContent(`
<table><tr><th aria-sort="none"><button>Name</button></th></tr></table>
<script>
  const th = document.querySelector('th');
  window.clicks = 0;
  document.querySelector('button').onclick = () => {
    window.clicks += 1;
    setTimeout(() => th.setAttribute('aria-sort', 'ascending'), 1500);
  };
</script>`);
        const name = new ColumnHeader(page.locator('th'));

        // The config shortens the expect timeout, so give the slow sort longer.
        await name.sortBy('ascending', 3, { timeout: 4000 });
        expect(await page.evaluate('window.clicks')).toBe(1);
    });
});

const SLIDER_HTML = `
<div id="s" role="slider" tabindex="0" aria-label="Volume" aria-valuemin="0" aria-valuemax="10"
     aria-valuenow="5" aria-valuetext="5 of 10" aria-orientation="vertical"></div>
<div id="d" role="slider" tabindex="0" aria-label="Plain" aria-valuenow="50"></div>
<div id="j" role="slider" tabindex="0" aria-label="Jumpy" aria-valuemin="0" aria-valuemax="10" aria-valuenow="0"></div>
<div id="f" role="slider" tabindex="0" aria-label="Frozen" aria-valuemin="0" aria-valuemax="10" aria-valuenow="5"></div>
<script>
document.getElementById('f').addEventListener('keydown', () => {});
for (const [id, step] of [['s', 1], ['d', 1], ['j', 4]]) {
    const el = document.getElementById(id);
    el.addEventListener('keydown', (event) => {
        const min = Number(el.getAttribute('aria-valuemin') ?? 0);
        const max = Number(el.getAttribute('aria-valuemax') ?? 100);
        let value = Number(el.getAttribute('aria-valuenow'));
        if (event.key === 'ArrowRight') value = Math.min(max, value + step);
        else if (event.key === 'ArrowLeft') value = Math.max(min, value - step);
        else if (event.key === 'Home') value = min;
        else if (event.key === 'End') value = max;
        el.setAttribute('aria-valuenow', String(value));
        el.setAttribute('aria-valuetext', value + ' of ' + max);
    });
}
</script>`;

test.describe('Slider', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(SLIDER_HTML);
    });

    test('reads value, range, text and orientation with APG defaults', async ({ page }) => {
        const volume = new Slider(page.locator('#s'));
        expect(await volume.value()).toBe(5);
        expect(await volume.min()).toBe(0);
        expect(await volume.max()).toBe(10);
        expect(await volume.valueText()).toBe('5 of 10');
        expect(await volume.orientation()).toBe('vertical');
        const plain = new Slider(page.locator('#d'));
        expect(await plain.max()).toBe(100);
        expect(await plain.valueText()).toBeNull();
        expect(await plain.orientation()).toBe('horizontal');
    });

    test('increment, decrement and the range shortcuts use the keyboard', async ({ page }) => {
        const volume = new Slider(page.locator('#s'));
        await volume.increment(3);
        await volume.expectValueNow(8);
        await volume.expectValueText('8 of 10');
        await volume.expectValueText(/^8/);
        await volume.decrement();
        await volume.expectValueNow(7);
        await volume.toMaximum();
        await volume.expectValueNow(10);
        await volume.toMinimum();
        await volume.expectValueNow(0);
    });

    test('setValue steps to the target, and uses Home and End at the limits', async ({ page }) => {
        const volume = new Slider(page.locator('#s'));
        await volume.setValue(8);
        expect(await volume.value()).toBe(8);
        await volume.setValue(2);
        await volume.setValue(10);
        await volume.setValue(0);
        await volume.expectValueNow(0);
    });

    test('setValue throws clearly for out-of-range, overshooting and stalled sliders', async ({
        page,
    }) => {
        await expect(new Slider(page.locator('#s')).setValue(11)).rejects.toThrow(
            /range is 0 to 10/,
        );
        await expect(new Slider(page.locator('#j')).setValue(6)).rejects.toThrow(/past it to 8/);
        await expect(new Slider(page.locator('#f')).setValue(7)).rejects.toThrow(
            /stopped changing at 5/,
        );
    });

    test('setValue fills a native range input, and refuses a value between steps', async ({
        page,
    }) => {
        await page.setContent(`<input type="range" aria-label="Price" max="1000" step="5" />
<script>
  window.keys = 0;
  document.querySelector('input').onkeydown = () => { window.keys += 1; };
</script>`);
        const price = new Slider(page.getByRole('slider'));

        await price.setValue(735);
        await price.expectValueNow(735);
        await price.setValue(0);
        await price.setValue(1000);
        expect(await page.evaluate('window.keys')).toBe(0);
        await expect(price.setValue(7)).rejects.toThrow(/steps jump past it to 5/);
    });

    test('expectValueNow fails on the wrong value', async ({ page }) => {
        await expect(new Slider(page.locator('#s')).expectValueNow(9)).rejects.toThrow(
            /aria-valuenow of locator\('#s'\)/,
        );
    });

    for (const target of [0.3, 0.7, 1]) {
        test(`setValue reaches ${String(target)} on a slider that adds up steps of 0.1`, async ({
            page,
        }) => {
            await page.setContent(`<div role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="2" aria-valuenow="0"></div>
<script>
  document.querySelector('div').onkeydown = ({ key, currentTarget }) => {
      const now = Number(currentTarget.getAttribute('aria-valuenow'));
      currentTarget.setAttribute('aria-valuenow', String(now + (key === 'ArrowRight' ? 0.1 : -0.1)));
  };
</script>`);
            const slider = new Slider(page.getByRole('slider'));

            await slider.setValue(target);
            await slider.expectValueNow(target);
            await expect(slider.expectValueNow(target + 0.1, { timeout: 200 })).rejects.toThrow();
        });
    }
});

const TREE_HTML = `
<ul role="tree">
    <li role="treeitem" id="dir" aria-expanded="false" aria-selected="false" onclick="
        this.setAttribute('aria-expanded', String(this.getAttribute('aria-expanded') !== 'true'));
    ">src</li>
    <li role="treeitem" id="leaf" aria-selected="false" onclick="
        for (const item of document.querySelectorAll('[role=treeitem]')) item.setAttribute('aria-selected', String(item === this));
    ">index.ts</li>
</ul>`;

test.describe('TreeItem', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(TREE_HTML);
    });

    test('isLeaf and isExpanded read the attributes', async ({ page }) => {
        const dir = new TreeItem(page.locator('#dir'));
        expect(await dir.isLeaf()).toBe(false);
        expect(await dir.isExpanded()).toBe(false);
        expect(await new TreeItem(page.locator('#leaf')).isLeaf()).toBe(true);
    });

    test('expand and collapse click only when needed', async ({ page }) => {
        const dir = new TreeItem(page.locator('#dir'));
        await dir.expand();
        await dir.expand();
        await dir.expectExpanded();
        await dir.collapse();
        await dir.collapse();
        await dir.expectCollapsed();
        await dir.toggle();
        expect(await dir.isExpanded()).toBe(true);
    });

    test('select clicks the item and asserts it is selected', async ({ page }) => {
        const leaf = new TreeItem(page.locator('#leaf'));
        await leaf.expectNotSelected();
        await leaf.select();
        expect(await leaf.isSelected()).toBe(true);
        await new TreeItem(page.locator('#dir')).expectNotSelected();
        await expect(leaf.expectNotSelected()).rejects.toThrow(/toHaveAttribute/);
    });
});

const CALENDAR_HTML = `
<table role="grid"><tr>
    <td role="gridcell" id="a" aria-selected="false" onclick="
        for (const c of document.querySelectorAll('[role=gridcell]')) c.setAttribute('aria-selected', String(c === this));
    ">14</td>
    <td role="gridcell" id="b" aria-disabled="true">15</td>
</tr></table>`;

test.describe('GridCell', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(CALENDAR_HTML);
    });

    test('is a Cell and reads its selected and disabled state', async ({ page }) => {
        const day = new GridCell(page.locator('#a'));
        expect(day).toBeInstanceOf(Cell);
        expect(await day.columnIndex()).toBe(1);
        expect(await day.isSelected()).toBe(false);
        expect(await day.isAriaDisabled()).toBe(false);
        expect(await new GridCell(page.locator('#b')).isAriaDisabled()).toBe(true);
    });

    test('select clicks the cell and asserts it is selected', async ({ page }) => {
        const day = new GridCell(page.locator('#a'));
        await day.expectNotSelected();
        await day.select();
        await day.expectSelected();
        await expect(day.expectNotSelected()).rejects.toThrow(/toHaveAttribute/);
    });

    test('inherited disabled assertions honour aria-disabled', async ({ page }) => {
        await new GridCell(page.locator('#b')).expectDisabled();
        await new GridCell(page.locator('#a')).expectEnabled();
    });
});

test.describe('native range Slider', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(`
<input type="range" aria-label="Volume" min="0" max="10" value="5">
<input type="range" aria-label="Plain">`);
    });

    test('reads the native value and range', async ({ page }) => {
        const volume = new Slider(page.getByRole('slider', { name: 'Volume' }));
        expect([await volume.value(), await volume.min(), await volume.max()]).toEqual([5, 0, 10]);
        const plain = new Slider(page.getByRole('slider', { name: 'Plain' }));
        expect([await plain.value(), await plain.min(), await plain.max()]).toEqual([50, 0, 100]);
    });

    test('moves and asserts the value', async ({ page }) => {
        const volume = new Slider(page.getByRole('slider', { name: 'Volume' }));
        await volume.setValue(8);
        await volume.expectValueNow(8);
        await expect(volume.expectValueNow(9, { timeout: 200 })).rejects.toThrow(/toHaveValue/);
        await volume.setValue(10);
        await volume.toMinimum({ timeout: 2000 });
        await volume.expectValueNow(0);
    });
});

test.describe('element assertions on a missing element', () => {
    test('fail, including the negative ones', async ({ page }) => {
        await page.setContent('<p>nothing here</p>');
        const missing = page.locator('#missing');
        const options = { timeout: 100 };
        const assertions = [
            async () => new Option(missing).expectNotSelected(options),
            async () => new Tab(missing).expectNotSelected(options),
            async () => new TreeItem(missing).expectNotSelected(options),
            async () => new Link(missing).expectNotCurrent(options),
            async () => new TextInput(missing).expectValid(options),
            async () => new Checkbox(missing).expectUnchecked(options),
            async () => new Switch(missing).expectUnchecked(options),
            async () => new MenuItem(missing).expectUnchecked(options),
        ];
        for (const assertion of assertions) {
            await expect(assertion()).rejects.toThrow(/100ms/);
        }
    });
});

test.describe('element options', () => {
    test('actions pass Playwright options on', async ({ page }) => {
        await page.setContent('<input type="checkbox" aria-label="Locked" disabled>');
        const locked = new Checkbox(page.getByRole('checkbox'));
        await expect(locked.check({ timeout: 100 })).rejects.toThrow(/100ms/);
        await expect(locked.setChecked(true, { timeout: 100 })).rejects.toThrow(/100ms/);
        await expect(
            new TextInput(page.locator('#missing')).fill('x', { timeout: 100 }),
        ).rejects.toThrow(/100ms/);
        await expect(new Option(page.locator('#missing')).select({ timeout: 100 })).rejects.toThrow(
            /100ms/,
        );
    });
});
