import { expect, test } from '@playwright/test';
import { BaseLocator, BasePage } from '../../../src/pom/index.ts';

class DemoPage extends BasePage {
    public readonly path = 'https://pom.test/demo';
    public readyCalls = 0;
    // eslint-disable-next-line no-restricted-syntax -- As in the guides: `generate-ui` cannot list a #name.
    private readonly heading = new BaseLocator(this.page.getByRole('heading', { level: 1 }));

    public override async waitUntilReady(): Promise<void> {
        this.readyCalls += 1;
        await this.heading.expectVisible();
    }

    public async expectTitle(text: string): Promise<void> {
        await this.heading.expectText(text);
    }
}

test.describe('BasePage', () => {
    test('goto opens the path, runs waitUntilReady and returns this', async ({ page }) => {
        await page.route('https://pom.test/demo', async (route) =>
            route.fulfill({ contentType: 'text/html', body: '<h1>Hello</h1>' }),
        );
        const demo = new DemoPage(page);
        const returned = await demo.goto();
        expect(returned).toBe(demo);
        expect(demo.readyCalls).toBe(1);
        await returned.expectTitle('Hello');
        expect(page.url()).toBe('https://pom.test/demo');
    });

    test('default waitUntilReady resolves without waiting', async ({ page }) => {
        class Plain extends BasePage {
            public readonly path = 'data:text/html,<p>plain</p>';
        }
        const plain = await new Plain(page).goto();
        await expect(plain.page.locator('p')).toHaveText('plain');
    });
});
