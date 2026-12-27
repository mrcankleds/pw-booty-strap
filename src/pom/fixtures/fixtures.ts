// Playwright Test fixtures that hand tests ready-made page objects (`web`), an API client
// (`http`), accessibility checks (`accessibility`) and Lighthouse checks (`lighthouse`). Import `test`
// from here instead of `@playwright/test` to get them.

import { test as base } from '@playwright/test';
import { AccessibilityFixture, type IAccessibilityOptions } from '../accessibility/index.ts';
import { LighthouseFixture, type ILighthouseOptions } from '../lighthouse/index.ts';
import { ApiClient } from '../utilities/ApiClient.ts';
import { skipTest } from '../../lib/skip-test.ts';
import { WebFixture } from './WebFixture.ts';

/**
 * Options for the fixtures, set in `playwright.config.ts` under `use` or with `test.use()`.
 *
 * @example
 * ```ts
 * import { defineConfig } from '@playwright/test';
 * import type { IBaseFixtureOptions } from 'pw-booty-strap/pom';
 *
 * export default defineConfig<IBaseFixtureOptions>({
 *     use: { baseURL: 'https://example.com', apiUrl: 'https://example.com/api' },
 * });
 * ```
 *
 * @public
 */
export interface IBaseFixtureOptions {
    /**
     * Base URL of the application's API, used by the `http` fixture.
     *
     * @defaultValue `undefined`, in which case using `http` fails with an explanation.
     */
    readonly apiUrl: string | undefined;
    /**
     * What the `accessibility` fixture checks, and which problems fail a test.
     *
     * @remarks
     * Playwright replaces the whole value, so `test.use({ accessibilityOptions })` does not keep the
     * settings of the config. To change something for one check, pass it to `accessibility.check()`.
     *
     * @defaultValue `{}`, which fails on serious and critical problems at WCAG levels A and AA.
     */
    readonly accessibilityOptions: IAccessibilityOptions;
    /**
     * What the `lighthouse` fixture checks, on which devices, and which scores fail a test.
     *
     * @remarks
     * Playwright replaces the whole value, so `test.use({ lighthouseOptions })` does not keep the
     * settings of the config. To change something for one check, pass it to `lighthouse.check()`.
     *
     * @defaultValue `{}`, which needs 50 for performance, 80 for best practices and SEO, and only
     * reports accessibility and agentic browsing.
     */
    readonly lighthouseOptions: ILighthouseOptions;
}

/**
 * The fixtures that {@link test} adds to every test.
 *
 * @public
 */
export interface IBaseFixtures {
    /** Creates and opens page objects for the test's `page`. */
    readonly web: WebFixture;
    /** Sends requests to the API configured as `apiUrl`, without opening a browser. */
    readonly http: ApiClient;
    /** Checks the test's `page`, or a part of it, for accessibility problems. */
    readonly accessibility: AccessibilityFixture;
    /** Checks the test's `page` with Lighthouse: speed, good practice, SEO and AI agents. Only in
     * Chromium. */
    readonly lighthouse: LighthouseFixture;
}

/**
 * Playwright Test's `test`, extended with the `web`, `http`, `accessibility` and `lighthouse`
 * fixtures and their options.
 *
 * @remarks
 * Fixtures are created only when a test asks for them, so a test that uses only `http` never
 * launches a browser. The `http` fixture uses Playwright's `request` fixture, which does not share
 * the browser's cookies; for requests made as the signed-in user, give the page object an
 * `apiUrl` and use `api` instead.
 *
 * @example
 * ```ts
 * import { expect, test } from 'pw-booty-strap/pom';
 *
 * test.use({ apiUrl: 'https://example.com/api' });
 *
 * test('lists users', async ({ http }) => {
 *     const response = await http.get('/users');
 *     await expect(response).toBeOK();
 * });
 * ```
 *
 * @public
 */
export const test = base.extend<IBaseFixtures & IBaseFixtureOptions>({
    apiUrl: [undefined, { option: true }],
    accessibilityOptions: [{}, { option: true }],
    lighthouseOptions: [{}, { option: true }],
    accessibility: async ({ page, accessibilityOptions }, use, testInfo) => {
        await use(new AccessibilityFixture(page, testInfo, accessibilityOptions));
    },
    lighthouse: async (
        { browserName, isMobile, launchOptions, lighthouseOptions: options, page },
        use,
        testInfo,
    ) => {
        if (browserName !== 'chromium') {
            skipTest('Lighthouse only works in Chromium.');
        }
        await use(new LighthouseFixture(page, { testInfo, isMobile, launchOptions, options }));
    },
    web: async ({ page }, use) => {
        await use(new WebFixture(page));
    },
    http: async ({ request, apiUrl }, use) => {
        if (apiUrl === undefined) {
            throw new Error(
                'The "http" fixture needs an API URL. Set `use: { apiUrl: "https://…" }` in ' +
                    'playwright.config.ts, or call `test.use({ apiUrl })` in the test file.',
            );
        }
        await use(new ApiClient(request, apiUrl));
    },
});

export { expect } from '@playwright/test';
