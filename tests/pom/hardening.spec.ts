import { expect, test } from '@playwright/test';
import { DatePicker } from '../../src/pom/organisms/date-picker/index.ts';
import { Pagination } from '../../src/pom/molecules/pagination/index.ts';
import { Tooltip } from '../../src/pom/molecules/tooltip/index.ts';

/** A closed panel beside an unrelated modal that Escape would close. */
const CLOSED_PANEL = `
<button>Open</button>
<div id="panel" role="dialog" aria-label="Panel" hidden></div>
<div id="other">Another modal</div>
<script>
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') document.getElementById('other').hidden = true;
  });
</script>`;

test.describe('close() on something already closed', () => {
    test('DatePicker leaves another modal open', async ({ page }) => {
        await page.setContent(`<div data-testid="picker"><input /></div>${CLOSED_PANEL}`);
        await new DatePicker(page.getByTestId('picker'), {
            trigger: page.getByRole('button', { name: 'Open' }),
            dialog: page.locator('#panel'),
        }).close();
        await expect(page.locator('#other')).toBeVisible();
    });
});

test('Tooltip follows an id that contains a backslash', async ({ page }) => {
    await page.setContent(
        '<button aria-describedby="tip\\one">Help</button><div id="tip\\one" role="tooltip">Saved</div>',
    );
    const tooltip = await Tooltip.forTrigger(page, { trigger: 'Help' });
    await tooltip.expectText('Saved');
});

test('Pagination finds controls named "Go to page 2"', async ({ page }) => {
    await page.setContent(`
<nav aria-label="Pagination">
  <button aria-current="page">1</button>
  <button aria-label="Go to page 2" onclick="this.previousElementSibling.removeAttribute('aria-current'); this.setAttribute('aria-current', 'page')">2</button>
</nav>`);
    const nav = new Pagination(page.getByRole('navigation'), {});
    await nav.goTo(2);
    await nav.expectCurrent(2);
});
