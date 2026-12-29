import { expect, test } from '@playwright/test';
import {
    type Checkable,
    Checkbox,
    Link,
    DisclosureButton,
    MenuItem,
    Option,
    Radio,
    Switch,
    Tab,
    TextInput,
} from '../../../src/pom/index.ts';

const DISCLOSURE_HTML = `
<button id="d" aria-expanded="false" onclick="
    this.setAttribute('aria-expanded', this.getAttribute('aria-expanded') === 'true' ? 'false' : 'true');
    document.getElementById('clicks').textContent = String(Number(document.getElementById('clicks').textContent) + 1);
">Details</button>
<p id="clicks">0</p>`;

test.describe('DisclosureButton', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(DISCLOSURE_HTML);
    });

    test('isExpanded reads aria-expanded', async ({ page }) => {
        const button = new DisclosureButton(page.locator('#d'));
        expect(await button.isExpanded()).toBe(false);
        await page.locator('#d').click();
        expect(await button.isExpanded()).toBe(true);
    });

    test('toggle flips the state each time', async ({ page }) => {
        const button = new DisclosureButton(page.locator('#d'));
        await button.toggle();
        await button.expectExpanded();
        await button.toggle();
        await button.expectCollapsed();
    });

    test('expand clicks once, and not again when already expanded', async ({ page }) => {
        const button = new DisclosureButton(page.locator('#d'));
        await button.expand();
        await button.expand();
        await expect(page.locator('#d')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#clicks')).toHaveText('1');
    });

    test('collapse does nothing when collapsed, and clicks when expanded', async ({ page }) => {
        const button = new DisclosureButton(page.locator('#d'));
        await button.collapse();
        await expect(page.locator('#clicks')).toHaveText('0');
        await button.expand();
        await button.collapse();
        await expect(page.locator('#d')).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('#clicks')).toHaveText('2');
    });

    test('expectExpanded and expectCollapsed fail on the wrong state', async ({ page }) => {
        const button = new DisclosureButton(page.locator('#d'));
        await button.expectCollapsed();
        await expect(button.expectExpanded()).rejects.toThrow(/toHaveAttribute/);
        await button.toggle();
        await button.expectExpanded();
        await expect(button.expectCollapsed()).rejects.toThrow(/toHaveAttribute/);
    });
});

const TAB_HTML = `
<div role="tablist">
    <button role="tab" id="one" aria-selected="true" onclick="pick(this)">One</button>
    <button role="tab" id="two" aria-selected="false" onclick="pick(this)">Two</button>
</div>
<script>
function pick(tab) {
    for (const other of document.querySelectorAll('[role=tab]')) {
        other.setAttribute('aria-selected', String(other === tab));
    }
}
</script>`;

test.describe('Tab', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(TAB_HTML);
    });

    test('isSelected reads aria-selected', async ({ page }) => {
        expect(await new Tab(page.locator('#one')).isSelected()).toBe(true);
        expect(await new Tab(page.locator('#two')).isSelected()).toBe(false);
    });

    test('select clicks the tab and asserts it is selected', async ({ page }) => {
        const two = new Tab(page.locator('#two'));
        await two.select();
        expect(await two.isSelected()).toBe(true);
        await new Tab(page.locator('#one')).expectNotSelected();
    });

    test('expectSelected and expectNotSelected fail on the wrong state', async ({ page }) => {
        const one = new Tab(page.locator('#one'));
        await one.expectSelected();
        await expect(one.expectNotSelected()).rejects.toThrow(/toHaveAttribute/);
        const two = new Tab(page.locator('#two'));
        await two.expectNotSelected();
        await expect(two.expectSelected()).rejects.toThrow(/toHaveAttribute/);
    });
});

const MENU_HTML = `
<div role="menu">
    <button role="menuitem" id="plain" onclick="document.getElementById('out').textContent = 'plain'">Open</button>
    <button role="menuitemcheckbox" id="check" aria-checked="false" onclick="
        this.setAttribute('aria-checked', this.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
    ">Wrap</button>
    <button role="menuitemradio" id="radio" aria-checked="true">Compact</button>
</div>
<p id="out">idle</p>`;

test.describe('MenuItem', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(MENU_HTML);
    });

    test('select clicks the item', async ({ page }) => {
        await new MenuItem(page.getByRole('menuitem', { name: 'Open' })).select();
        await expect(page.locator('#out')).toHaveText('plain');
    });

    test('isChecked reads aria-checked', async ({ page }) => {
        const check = new MenuItem(page.getByRole('menuitemcheckbox', { name: 'Wrap' }));
        expect({ checked: await check.isChecked() }).toEqual({ checked: false });
        await check.select();
        expect({ checked: await check.isChecked() }).toEqual({ checked: true });
        expect({
            checked: await new MenuItem(page.getByRole('menuitemradio')).isChecked(),
        }).toEqual({ checked: true });
    });

    test('expectChecked and expectUnchecked assert the state', async ({ page }) => {
        const check = new MenuItem(page.locator('#check'));
        await check.expectUnchecked();
        await expect(check.expectChecked()).rejects.toThrow(/toHaveAttribute/);
        await check.select();
        await check.expectChecked();
        await expect(check.expectUnchecked()).rejects.toThrow(/toHaveAttribute/);
    });
});

/** Reads once via the wrapper's `isChecked`, keeping that method under test. */
async function readChecked(control: Checkable): Promise<boolean> {
    return await control.isChecked();
}

test.describe('TextInput', () => {
    const markup = `
<input id="t" aria-label="Name" />
<textarea id="a" aria-label="Bio" required aria-invalid="true">hello</textarea>
<input id="r" aria-label="Role" aria-required="true" />`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(markup);
    });

    test('fill, value, clear and expectEmpty', async ({ page }) => {
        const input = new TextInput(page.locator('#t'));
        await input.expectEmpty();
        await input.fill('Ada');
        expect(await input.value()).toBe('Ada');
        await input.expectValue(/^Ad/);
        await expect(input.expectEmpty()).rejects.toThrow(/toHaveValue/);
        await input.clear();
        await input.expectEmpty();
    });

    test('works on a textarea', async ({ page }) => {
        const area = new TextInput(page.locator('#a'));
        await area.expectValue('hello');
        await area.fill('bye');
        expect(await area.value()).toBe('bye');
    });

    test('expectInvalid and expectValid read aria-invalid', async ({ page }) => {
        const valid = new TextInput(page.locator('#t'));
        const invalid = new TextInput(page.locator('#a'));
        await valid.expectValid();
        await invalid.expectInvalid();
        await expect(valid.expectInvalid()).rejects.toThrow(/toHaveAttribute/);
        await expect(invalid.expectValid()).rejects.toThrow(/toHaveAttribute/);
    });

    test('expectRequired supports required and aria-required', async ({ page }) => {
        await new TextInput(page.locator('#a')).expectRequired();
        await new TextInput(page.locator('#r')).expectRequired();
        await expect(new TextInput(page.locator('#t')).expectRequired()).rejects.toThrow(
            /toHaveCount/,
        );
    });
});

test.describe('Checkbox', () => {
    const markup = `
<input id="n" type="checkbox" aria-label="Native" />
<div id="x" role="checkbox" tabindex="0" aria-checked="false" aria-label="Aria"
     onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') === 'true' ? 'false' : 'true')">&nbsp;</div>
<div id="m" role="checkbox" aria-checked="mixed" aria-label="Mixed">&nbsp;</div>
<input id="i" type="checkbox" aria-label="Indeterminate" />
<script>document.getElementById('i').indeterminate = true;</script>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(markup);
    });

    for (const selector of ['#n', '#x']) {
        test(`check, uncheck and setChecked work on ${selector}`, async ({ page }) => {
            const box = new Checkbox(page.locator(selector));
            expect(await readChecked(box)).toBe(false);
            await box.expectUnchecked();
            await box.check();
            await box.expectChecked();
            expect(await readChecked(box)).toBe(true);
            await box.uncheck();
            await box.expectUnchecked();
            await box.setChecked(true);
            await box.setChecked(true);
            await box.expectChecked();
            await box.setChecked(false);
            await box.expectUnchecked();
            await expect(box.expectChecked()).rejects.toThrow(/toBeChecked/);
        });
    }

    test('expectMixed supports aria-checked mixed and native indeterminate', async ({ page }) => {
        await new Checkbox(page.locator('#m')).expectMixed();
        await new Checkbox(page.locator('#i')).expectMixed();
        await expect(new Checkbox(page.locator('#n')).expectMixed()).rejects.toThrow(/toBeChecked/);
    });
});

test.describe('Radio', () => {
    const markup = `
<input id="a" type="radio" name="g" aria-label="A" />
<input id="b" type="radio" name="g" aria-label="B" />
<div id="x" role="radio" tabindex="0" aria-checked="false" aria-label="Aria"
     onclick="this.setAttribute('aria-checked', 'true')">&nbsp;</div>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(markup);
    });

    test('select checks a native radio and unchecks its group peer', async ({ page }) => {
        const a = new Radio(page.locator('#a'));
        const b = new Radio(page.locator('#b'));
        await a.select();
        await a.expectChecked();
        await b.expectUnchecked();
        await b.select();
        await b.expectChecked();
        expect(await readChecked(a)).toBe(false);
    });

    test('check checks a radio and is idempotent', async ({ page }) => {
        const radio = new Radio(page.locator('#a'));
        await radio.check();
        await radio.check();
        await radio.expectChecked();
    });

    test('select works on an ARIA radio and is idempotent', async ({ page }) => {
        const radio = new Radio(page.locator('#x'));
        await radio.select();
        await radio.select();
        await radio.expectChecked();
    });
});

test.describe('Switch', () => {
    const markup = `
<button id="s" role="switch" aria-checked="false" aria-label="Wi-Fi"
    onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') === 'true' ? 'false' : 'true')"></button>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(markup);
    });

    test('check and uncheck wait for a state that changes a moment later', async ({ page }) => {
        // Angular Material and Fluent UI update the attribute after the click has finished.
        await page.setContent(`<button role="switch" aria-checked="false" onclick="setTimeout(() => {
            this.setAttribute('aria-checked', String(this.getAttribute('aria-checked') !== 'true'));
        }, 200)">Alerts</button>`);
        const toggle = new Switch(page.getByRole('switch'));

        await toggle.check();
        expect(await readChecked(toggle)).toBe(true);
        await toggle.uncheck();
        expect(await readChecked(toggle)).toBe(false);
    });

    test('check still fails if the state never changes', async ({ page }) => {
        await page.setContent('<button role="switch" aria-checked="false">Alerts</button>');
        const toggle = new Switch(page.getByRole('switch'));

        await expect(toggle.check({ timeout: 300 })).rejects.toThrow('did not change its state');
    });

    test('check, uncheck and isChecked report the state', async ({ page }) => {
        const toggle = new Switch(page.locator('#s'));
        await toggle.expectUnchecked();
        await toggle.check();
        await toggle.check();
        await toggle.expectChecked();
        expect(await readChecked(toggle)).toBe(true);
        await toggle.uncheck();
        await toggle.uncheck();
        await toggle.expectUnchecked();
    });

    test('toggle flips the state each time', async ({ page }) => {
        const toggle = new Switch(page.locator('#s'));
        await toggle.toggle();
        await toggle.expectChecked();
        await toggle.toggle();
        await toggle.expectUnchecked();
        await expect(toggle.expectChecked()).rejects.toThrow(/toBeChecked/);
    });
});

test.describe('Option', () => {
    const markup = `
<ul role="listbox" aria-label="City">
    <li role="option" id="l" aria-selected="false" onclick="
        for (const o of document.querySelectorAll('[role=option]')) o.setAttribute('aria-selected', String(o === this));
    ">London</li>
    <li role="option" id="p" aria-selected="false">Paris</li>
</ul>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(markup);
    });

    test('select clicks and reports selection', async ({ page }) => {
        const london = new Option(page.getByRole('option', { name: 'London' }));
        const paris = new Option(page.locator('#p'));
        expect(await london.isSelected()).toBe(false);
        await london.expectNotSelected();
        await london.select();
        await london.expectSelected();
        expect(await london.isSelected()).toBe(true);
        await paris.expectNotSelected();
    });

    test('expectations fail on the wrong state', async ({ page }) => {
        const london = new Option(page.locator('#l'));
        await expect(london.expectSelected()).rejects.toThrow(/toHaveAttribute/);
        await london.select();
        await expect(london.expectNotSelected()).rejects.toThrow(/toHaveAttribute/);
    });
});

test.describe('Link', () => {
    const markup = `
<nav>
  <a id="h" href="/home" aria-current="page">Home</a>
  <a id="a" href="/about" aria-current="false">About</a>
  <a id="n">Nowhere</a>
</nav>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(markup);
    });

    test('reads and asserts href', async ({ page }) => {
        const about = new Link(page.getByRole('link', { name: 'About' }));
        expect(await about.href()).toBe('/about');
        await about.expectHref(/^\/ab/);
        expect(await new Link(page.locator('#n')).href()).toBeNull();
    });

    test('reports and asserts the current state', async ({ page }) => {
        const home = new Link(page.locator('#h'));
        const about = new Link(page.locator('#a'));
        expect(await home.isCurrent()).toBe(true);
        expect(await about.isCurrent()).toBe(false);
        expect(await new Link(page.locator('#n')).isCurrent()).toBe(false);
        await home.expectCurrent();
        await about.expectNotCurrent();
        await new Link(page.locator('#n')).expectNotCurrent();
        await expect(about.expectCurrent()).rejects.toThrow(/toHaveAttribute/);
    });
});
