import { defineEnv } from 'pw-booty-strap';

// The two demo sites and the browsers used to test them.
export const ENV = defineEnv({
    SHOP_URL: 'http://127.0.0.1:4173',
    DELIVERY_URL: 'http://127.0.0.1:4174',
    BROWSERS: {
        default: ['chromium'],
        mobile: ['iPhone 15', 'Pixel 7'],
        all: ['chromium', 'firefox', 'webkit', 'iPhone 15'],
    },
});
export const { SHOP_URL, DELIVERY_URL } = ENV;
