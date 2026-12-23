// Where the two sites under test run. Set SHOP_URL or DELIVERY_URL to test a deployed environment.
export const SHOP_URL = process.env['SHOP_URL'] ?? 'http://127.0.0.1:4173';
export const DELIVERY_URL = process.env['DELIVERY_URL'] ?? 'http://127.0.0.1:4174';
