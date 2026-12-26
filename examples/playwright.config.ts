import { devices } from '@playwright/test';
import { defineConfig, withTag } from 'pw-booty-strap';
import { DELIVERY_URL, SHOP_URL } from './env.js';
import { TAGS } from './tests/tags.js';

const CI = Boolean(process.env['CI']);

// The demo sites. Replace them with the commands that start your own applications. A site whose
// address is set in the environment is already running, so nothing is started for it.
const SERVERS = [
    { name: 'shop', address: 'SHOP_URL', url: SHOP_URL },
    { name: 'delivery', address: 'DELIVERY_URL', url: DELIVERY_URL },
].filter(({ address }) => process.env[address] === undefined);

export default defineConfig({
    testDir: './tests',
    fullyParallel: true,
    forbidOnly: CI,
    retries: CI ? 2 : 0,
    // Traces and HTML reports can store tokens, so both stay off when a suite signs in.
    reporter: 'list',
    // The shop is the main site. Pages of the delivery site give their full address.
    use: { baseURL: SHOP_URL, trace: 'off', screenshot: 'only-on-failure' },
    webServer: SERVERS.map(({ name, url }) => ({
        name,
        command: `node server/${name}/server.ts`,
        url: `${url}/login`,
        reuseExistingServer: !CI,
    })),
    projects: [
        // Tests with these tags run once. Every other test runs in each browser that you add below.
        { name: 'api', grep: withTag(TAGS.layer.api) },
        {
            name: 'accessibility',
            grep: withTag(TAGS.check.accessibility),
            use: { ...devices['Desktop Chrome'] },
        },
        {
            name: 'lighthouse',
            grep: withTag(TAGS.check.performance),
            use: { ...devices['Desktop Chrome'] },
        },
        {
            name: 'chromium',
            grepInvert: withTag(TAGS.layer.api, TAGS.check.accessibility, TAGS.check.performance),
            use: { ...devices['Desktop Chrome'] },
        },
    ],

    // The APIs under test: `generate-api` creates a typed client for each, and tests call them as
    // `api.shop` and `api.delivery`. Run it after changing this or a schema.
    api: {
        shop: { schema: 'shop-api.yaml', baseUrl: `${SHOP_URL}/api` },
        delivery: { schema: 'delivery-api.yaml', baseUrl: `${DELIVERY_URL}/api` },
    },
    apiOptions: {
        identities: 'tests/identities.ts',
        // Whatever a test creates is deleted when it ends, as whoever created it.
        cleanUp: true,
        // `generate-api` also writes tests for every endpoint, to tests/generated/api.
        generateTests: true,
    },
    // `generate-ui` writes tests for each page object, to tests/generated/ui.
    ui: { pages: 'tests/pages/index.ts', fixtures: 'tests/fixtures.ts' },
});
