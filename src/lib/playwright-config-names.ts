/**
 * The config file names that Playwright looks for, in its own order.
 *
 * @internal
 */
export const PLAYWRIGHT_CONFIG_NAMES = [
    'playwright.config.ts',
    'playwright.config.js',
    'playwright.config.mts',
    'playwright.config.mjs',
    'playwright.config.cts',
    'playwright.config.cjs',
] as const;
