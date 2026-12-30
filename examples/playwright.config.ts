import { defineConfig } from 'pw-booty-strap';
import { DELIVERY_URL, ENV, SHOP_URL } from './env.js';

const CI = Boolean(process.env['CI']);

// The demo sites. Replace them with the commands that start your own applications. A site whose
// address is set in the environment is already running, so nothing is started for it.
const SERVERS = [
    ...(process.env['SHOP_URL'] === undefined ? [{ name: 'shop', url: SHOP_URL }] : []),
    ...(process.env['DELIVERY_URL'] === undefined ? [{ name: 'delivery', url: DELIVERY_URL }] : []),
];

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
    browsers: ENV.BROWSERS,

    // The APIs under test: `generate-api` creates a typed client for each, and tests call them as
    // `api.shop`, `api.delivery` and `api.reviews`, which is a GraphQL API. Run it after changing this
    // or a schema.
    api: {
        shop: { schema: 'shop-api.yaml', baseUrl: `${SHOP_URL}/api` },
        delivery: { schema: 'delivery-api.yaml', baseUrl: `${DELIVERY_URL}/api` },
        reviews: { schema: 'reviews-api.graphql', baseUrl: `${SHOP_URL}/graphql` },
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
