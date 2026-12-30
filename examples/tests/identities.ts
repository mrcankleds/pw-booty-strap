import { defineIdentities, oauth2, uiLogin } from 'pw-booty-strap/auth';
import { DELIVERY_URL, SHOP_URL } from '../env.js';
import { CourierLoginPage, LoginPage } from './pages/index.js';

// The shop's two APIs, the products and the reviews, accept the same token.
const SHOP_TOKEN = oauth2.clientCredentials({
    tokenUrl: `${SHOP_URL}/oauth/token`,
    clientId: 'shop-tests',
    clientSecret: () => process.env['SHOP_CLIENT_SECRET'] ?? 'demo-secret',
});

// Who the tests can run as. The fallbacks are the demo sites' credentials: with a real service,
// read secrets from the environment only, using `env('NAME')`.
export const IDENTITIES = defineIdentities(
    {
        // A machine-to-machine client that sets up data. It has a token for each API, under the API's
        // name, so neither service is sent the other's. Tokens are cached and shared by workers.
        admin: {
            credentials: {
                shop: SHOP_TOKEN,
                reviews: SHOP_TOKEN,
                delivery: oauth2.clientCredentials({
                    tokenUrl: `${DELIVERY_URL}/oauth/token`,
                    clientId: 'delivery-tests',
                    clientSecret: () =>
                        process.env['DELIVERY_CLIENT_SECRET'] ?? 'demo-delivery-secret',
                }),
            },
        },
        // A customer who signs in through the browser once; the saved session is then reused.
        shopper: {
            storageState: uiLogin(
                {
                    email: () => process.env['SHOPPER_EMAIL'] ?? 'sam@example.com',
                    password: () => process.env['SHOPPER_PASSWORD'] ?? 'demo-password',
                },
                async ({ page, email, password }) => {
                    const login = new LoginPage(page);
                    await page.goto(`${SHOP_URL}${login.path}`);
                    await login.signIn(email, password);
                    await page.waitForURL(`${SHOP_URL}/`);
                },
            ),
        },
        // A courier, who signs in to the delivery site instead of the shop.
        courier: {
            storageState: uiLogin(
                {
                    courierNumber: () => process.env['COURIER_NUMBER'] ?? 'C-204',
                    pin: () => process.env['COURIER_PIN'] ?? '4821',
                },
                async ({ page, courierNumber, pin }) => {
                    const login = new CourierLoginPage(page);
                    await login.goto();
                    await login.signIn(courierNumber, pin);
                    await page.waitForURL(`${DELIVERY_URL}/`);
                },
            ),
        },
        // Somebody who has not signed in.
        guest: {},
    },
    // Unless a test says otherwise, the APIs are called by the administrator, who may set up data,
    // and the browser belongs to the shopper.
    { defaultApiIdentity: 'admin', defaultUiIdentity: 'shopper' },
);
