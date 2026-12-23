import { expect, test } from './fixtures.js';
import { CataloguePage, CourierLoginPage, LoginPage, ParcelsPage } from './pages/index.js';

// These tests sign in themselves, so the browser starts signed out.
test.use({ identity: { ui: 'guest' } });

test('a customer signs in and lands in the shop', async ({ web }) => {
    const login = await web.open(LoginPage);

    await login.signIn('sam@example.com', 'demo-password');

    await web.create(CataloguePage).header.greeting.expectText('Signed in as Sam');
});

test('a wrong password is reported', async ({ web }) => {
    const login = await web.open(LoginPage);

    await login.signIn('sam@example.com', 'not-the-password');

    await login.form.error.expectMessage('Email or password is incorrect.');
});

test('a guest signs in on the way to the checkout', async ({ page, web }) => {
    await page.goto('/checkout');

    await web.create(LoginPage).signIn('sam@example.com', 'demo-password');

    await expect(page).toHaveURL('/checkout');
});

test('the delivery site asks a visitor to sign in as a courier', async ({ page, web }) => {
    const parcels = web.create(ParcelsPage);
    const login = web.create(CourierLoginPage);

    await parcels.goto();
    await expect(page).toHaveURL(login.path);

    await login.signIn('C-204', '4821');
    await expect(page).toHaveURL(parcels.path);
});
