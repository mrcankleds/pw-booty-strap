import { expect, test, type Locator } from '@playwright/test';
import { Tabs } from '../../../src/pom/organisms/tabs/index.ts';

interface IVariant {
    readonly manual?: boolean;
    readonly vertical?: boolean;
}

/** Builds an APG tabs widget: Profile, Billing (disabled optionally) and Security. */
function html({ manual = false, vertical = false }: IVariant = {}): string {
    return `
<section data-testid="settings">
  <div role="tablist" ${vertical ? 'aria-orientation="vertical"' : ''}>
    <button role="tab" id="t-profile" aria-controls="p-profile" aria-selected="true" tabindex="0">Profile</button>
    <button role="tab" id="t-billing" aria-controls="p-billing" aria-selected="false" tabindex="-1">Billing</button>
    <button role="tab" id="t-security" aria-controls="p-security" aria-selected="false" tabindex="-1" aria-disabled="true" disabled>Security</button>
  </div>
  <div role="tabpanel" id="p-profile" aria-labelledby="t-profile">Profile form</div>
  <div role="tabpanel" id="p-billing" aria-labelledby="t-billing" hidden>Payment methods</div>
  <div role="tabpanel" id="p-security" aria-labelledby="t-security" hidden>Passwords</div>
  <button id="outside">Outside</button>
</section>
<script>
  const manual = ${String(manual)};
  const next = ${vertical ? "'ArrowDown'" : "'ArrowRight'"};
  const prev = ${vertical ? "'ArrowUp'" : "'ArrowLeft'"};
  const tabs = [...document.querySelectorAll('[role=tab]')].filter((t) => !t.disabled);
  function activate(tab) {
    for (const t of document.querySelectorAll('[role=tab]')) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    }
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => activate(tab));
    tab.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(tab);
      let target;
      if (e.key === next) target = tabs[(i + 1) % tabs.length];
      else if (e.key === prev) target = tabs[(i + tabs.length - 1) % tabs.length];
      else if (manual && (e.key === 'Enter' || e.key === ' ')) return activate(tab);
      else return;
      e.preventDefault();
      target.focus();
      if (!manual) activate(target);
    });
  }
</script>`;
}

function create(root: Locator): Tabs<{
    tabs: { profile: string; billing: string };
}> {
    return new Tabs(root, { tabs: { profile: 'Profile', billing: 'Billing' } });
}

test.describe('tabs component', () => {
    test('selects tabs, reads selection and asserts the panel', async ({ page }) => {
        await page.setContent(html());
        const tabs = create(page.getByTestId('settings'));

        await tabs.expectSelected('profile');
        expect(await tabs.selectedName()).toBe('profile');
        await tabs.expectPanelText('Profile form');

        await tabs.select('billing');
        await tabs.expectSelected('billing');
        expect(await tabs.isSelected('profile')).toBe(false);
        expect(await tabs.selectedName()).toBe('billing');
        await tabs.expectPanelText('Payment');
        await tabs.expectExactPanelText('Payment methods');
        await expect(tabs.expectExactPanelText('Payment', { timeout: 200 })).rejects.toThrow();
        await expect(tabs.locators.billingTab).toHaveAttribute('aria-selected', 'true');
        await expect(tabs.locators.tabList).toBeVisible();
        await expect(tabs.locators.activePanel).toHaveText('Payment methods');
    });

    test('expectSelected needs the tabs to be on the page', async ({ page }) => {
        await page.setContent('<p>No tabs here</p>');
        const tabs = create(page.getByTestId('settings'));

        await expect(tabs.expectSelected([], { timeout: 200 })).rejects.toThrow(
            /Tabs is not on the page/u,
        );
        await expect(tabs.expectSelected('profile', { timeout: 200 })).rejects.toThrow(
            /Tabs is not on the page/u,
        );
    });

    test('finds a tab by a regular expression', async ({ page }) => {
        await page.setContent(html());
        const tabs = new Tabs(page.getByTestId('settings'), {
            tabs: { profile: /^prof/iu, billing: 'Billing' },
        });

        await tabs.select('billing');
        await tabs.expectSelected(['billing']);
        await tabs.select('profile');
        expect(await tabs.selectedName()).toBe('profile');
    });

    test('moves selection with arrow keys and wraps', async ({ page }) => {
        await page.setContent(html());
        const tabs = create(page.getByTestId('settings'));

        await tabs.selectNext();
        await tabs.expectSelected('billing');
        await tabs.selectNext();
        await tabs.expectSelected('profile');
        await tabs.selectPrevious();
        await tabs.expectSelected('billing');
    });

    test('uses up and down keys for a vertical tab list', async ({ page }) => {
        await page.setContent(html({ vertical: true }));
        const tabs = create(page.getByTestId('settings'));

        await tabs.selectNext();
        await tabs.expectSelected('billing');
        await tabs.selectPrevious();
        await tabs.expectSelected('profile');
    });

    test('manual activation: select works, selectNext does not move selection', async ({
        page,
    }) => {
        await page.setContent(html({ manual: true }));
        const tabs = create(page.getByTestId('settings'));

        await expect(tabs.selectNext()).rejects.toThrow();
        await tabs.expectSelected('profile');
        await tabs.select('billing');
        await tabs.expectSelected('billing');
    });

    test('finds a panel through aria-controls, including a hidden one', async ({ page }) => {
        await page.setContent(html());
        const tabs = create(page.getByTestId('settings'));

        const billing = await tabs.panel('billing');
        await billing.expectHidden();
        await tabs.select('billing');
        await billing.expectText('Payment methods');
    });

    test('asserts a disabled tab', async ({ page }) => {
        await page.setContent(html());
        const tabs = new Tabs(page.getByTestId('settings'), {
            tabs: { profile: 'Profile', security: 'Security' },
        });

        await tabs.expectDisabled('security');
        await expect(tabs.expectDisabled('profile')).rejects.toThrow();
    });

    test('supports a tab list override, extra elements and raw tab locators', async ({ page }) => {
        await page.setContent(html());
        const tabs = new Tabs(page.getByTestId('settings'), {
            tabList: (root) => root.locator('[role=tablist]'),
            tabs: { profile: page.locator('#t-profile'), billing: 'Billing' },
            elements: { outside: (root) => root.locator('#outside') },
        });

        await tabs.elements.outside.expectVisible();
        await expect(tabs.locators.outside).toHaveText('Outside');
        await tabs.select('billing');
        await tabs.expectSelected('billing');
        await expect(tabs.locators.profileTab).toHaveText('Profile');
    });

    test('rejects the reserved tab name and colliding locator names', async ({ page }) => {
        await page.setContent(html());
        const root = page.getByTestId('settings');

        expect(() => new Tabs(root, { tabs: { list: 'Profile' } })).toThrow(/"list" is reserved/);
        expect(
            () =>
                new Tabs(root, {
                    tabs: { profile: 'Profile' },
                    elements: { profileTab: (r) => r.locator('#t-profile') },
                }),
        ).toThrow(/locator "profileTab" is defined more than once/);
        expect(
            () =>
                new Tabs(root, {
                    tabs: { profile: 'Profile' },
                    elements: { tabList: (r) => r.locator('div') },
                }),
        ).toThrow(/locator "tabList" is defined more than once/);
    });

    test('throws when a tab has no aria-controls', async ({ page }) => {
        await page.setContent(
            '<div id="r"><div role="tablist"><button role="tab" aria-selected="true">A</button></div></div>',
        );
        const tabs = new Tabs(page.locator('#r'), { tabs: { a: 'A' } });

        await expect(tabs.panel('a')).rejects.toThrow(/no aria-controls/);
    });

    test.describe('atomic group assertions', () => {
        const markup = (script: string): string => `
<section data-testid="settings">
  <div role="tablist">
    <button role="tab" id="t-profile" aria-selected="true">Profile</button>
    <button role="tab" id="t-billing" aria-selected="true">Billing</button>
  </div>
</section>
<script>${script}</script>`;

        test('rejects a state that never existed at one moment', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    document.getElementById('t-profile').setAttribute('aria-selected', 'false');
                    document.getElementById('t-billing').setAttribute('aria-selected', 'false');
                }, 300);`),
            );
            const tabs = create(page.getByTestId('settings'));

            await expect(tabs.expectSelected('profile')).rejects.toThrow();
        });

        test('passes once the exact selection is reached', async ({ page }) => {
            await page.setContent(
                markup(`setTimeout(() => {
                    document.getElementById('t-billing').setAttribute('aria-selected', 'false');
                }, 300);`),
            );
            const tabs = create(page.getByTestId('settings'));

            await tabs.expectSelected('profile');
        });
    });
});

export type TTypedTabLocator = Tabs<{ tabs: { profile: string } }>['locators']['profileTab'];

// @ts-expect-error billing was not configured
export type TUnavailableTab = Tabs<{ tabs: { profile: string } }>['tabs']['billing'];
type TProfileOnlyLocators = Tabs<{ tabs: { profile: string } }>['locators'];
// @ts-expect-error billing was not configured
export type TUnavailableTabLocator = TProfileOnlyLocators['billingTab'];
export function missingTabs(root: Locator): unknown {
    // @ts-expect-error tabs is required
    return new Tabs(root, {});
}

test.describe('tabs nested in a panel', () => {
    test('takes a panel option', async ({ page }) => {
        await page.setContent(`<section>
            <div role="tablist"><button role="tab" aria-selected="true">Outer</button></div>
            <div role="tabpanel" id="outer">Outer text
                <div role="tablist" hidden></div>
                <div role="tabpanel">Inner text</div>
            </div></section>`);
        const tabs = new Tabs(page.locator('section'), {
            tabs: { outer: 'Outer' },
            tabList: (root) => root.getByRole('tablist').first(),
            panel: (root) => root.locator('#outer'),
        });

        await tabs.expectPanelText('Outer text', { timeout: 500 });
        await expect(tabs.locators.activePanel).toHaveId('outer');
    });
});
