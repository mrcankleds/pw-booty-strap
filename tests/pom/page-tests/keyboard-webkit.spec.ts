// The generated keyboard test in WebKit, where it cannot run.

import { definePage, expect, PageTests, test } from '../../../src/pom/index.ts';

class ShopPage extends definePage({ path: 'https://site.test/shop' }) {}

test('is skipped, and says why', async ({ page, web }) => {
    await page.route('https://site.test/**', async (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>Shop</title><h1>Shop</h1>' }),
    );

    await expect(
        new PageTests('ShopPage', ShopPage).expectWorksWithKeyboard({ web }),
    ).rejects.toThrow('the Tab key leaves out links');
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});
