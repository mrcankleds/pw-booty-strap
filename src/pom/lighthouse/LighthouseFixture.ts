import type { LaunchOptions, Page, TestInfo } from '@playwright/test';
import { skipTest } from '../../lib/skip-test.ts';
import { safePageUrl } from '../accessibility/problems.ts';
import { runLighthouse } from './run-lighthouse.ts';
import {
    isTooLow,
    minimumScores,
    readScores,
    scoreMessage,
    scoresFor,
    scoreSummary,
} from './scores.ts';
import type { ILighthouseOptions, TLighthouseDevice } from './types.ts';

/** How much longer a test may take for each check, in milliseconds. */
const EXTRA_TIME = 60_000;

/**
 * What a check needs to know about the running test.
 *
 * @internal
 */
export interface ILighthouseSetup {
    /** The running test, whose report gets the results. */
    readonly testInfo: TestInfo;
    /** Whether the project tests a phone or a tablet. */
    readonly isMobile: boolean;
    /** The `launchOptions` of the config. */
    readonly launchOptions: LaunchOptions;
    /** The `lighthouseOptions` of the test. */
    readonly options: ILighthouseOptions;
}

/**
 * Leaves out what does not make it another page: the query and the fragment.
 *
 * @param url - The address.
 * @returns The origin and path.
 */
function placeOf(url: string): string {
    const { origin, pathname } = new URL(url);
    return origin + pathname;
}

/**
 * Finds the lowest scores that pass on a device. Skips the test when there is nothing to check.
 *
 * @param device - How to look at the page.
 * @param settings - The settings of the config, then those of the check.
 * @returns Lighthouse's name for each score to check, and its lowest value.
 */
function minimumsFor(
    device: TLighthouseDevice,
    ...settings: readonly ILighthouseOptions[]
): ReadonlyMap<string, number> {
    const scores = scoresFor(device, ...settings);
    if (scores === undefined) {
        skipTest(`The Lighthouse settings turn \`${device}\` off.`);
    }
    const minimums = minimumScores(scores);
    return minimums.size === 0
        ? skipTest('The Lighthouse settings turn every check off.')
        : minimums;
}

/**
 * Checks how fast a page loads, whether it follows good practice, and whether search engines and AI
 * agents can read it, with [Lighthouse](https://github.com/GoogleChrome/lighthouse): the `lighthouse` fixture.
 *
 * @remarks
 * It needs a project that uses Chromium. In Firefox and WebKit, a test that asks for the fixture is
 * skipped.
 *
 * @example
 * ```ts
 * import { TAGS } from 'pw-booty-strap';
 * import { test } from 'pw-booty-strap/pom';
 *
 * test('the shop loads fast', { tag: [TAGS.check.performance] }, async ({ web, lighthouse }) => {
 *     await web.open(ShopPage);
 *
 *     await lighthouse.check({ desktop: { performance: 80 } });
 * });
 * ```
 *
 * @public
 */
export class LighthouseFixture {
    /** The page that is checked. */
    readonly #page: Page;
    /** What is known about the running test. */
    readonly #setup: ILighthouseSetup;

    /**
     * Creates the fixture.
     *
     * @param page - The page to check.
     * @param setup - What is known about the running test.
     *
     * @internal
     */
    public constructor(page: Page, setup: ILighthouseSetup) {
        this.#page = page;
        this.#setup = setup;
    }

    /**
     * Checks the address that the page is at.
     *
     * @remarks
     * Lighthouse opens the address again in a browser of its own, with the cookies and the local storage
     * of the test. So it does not see what the test clicked, typed or mocked.
     *
     * The report shows each score and the lowest that passes. What lowers them is attached as
     * `lighthouse.json`. The test gets a minute more for each check.
     *
     * @param options - Settings for this check, over those of the config.
     * @param device - `'desktop'` or `'mobile'`. Defaults to what the project tests: `'mobile'` when it
     *   has `isMobile: true`. The check is skipped when the settings turn the device off.
     * @returns Nothing. It passes when no score is lower than the settings say.
     * @throws An `Error` that lists the scores that are too low, or that says how to install Lighthouse
     * or why it could not check the page.
     */
    public async check(
        options: ILighthouseOptions = {},
        device: TLighthouseDevice = this.#setup.isMobile ? 'mobile' : 'desktop',
    ): Promise<void> {
        const { testInfo, launchOptions, options: configured } = this.#setup;
        const minimums = minimumsFor(device, configured, options);
        const { fullReport } = { ...configured, ...options };
        const url = this.#page.url();
        const shownUrl = safePageUrl(url);
        if (shownUrl === undefined) {
            throw new Error(
                'Lighthouse opens the address of the page again, but this page has no web address. Open it with `web.open()` or `page.goto()` first.',
            );
        }
        if (testInfo.timeout > 0) {
            testInfo.setTimeout(testInfo.timeout + EXTRA_TIME);
        }
        const { result, finalUrl, report } = await runLighthouse({
            url,
            categories: [...minimums.keys()],
            isMobile: device === 'mobile',
            storageState: await this.#page.context().storageState(),
            launchOptions,
        });
        if (placeOf(finalUrl) !== placeOf(url)) {
            throw new Error(
                `Lighthouse opened ${shownUrl}, but was sent to ${safePageUrl(finalUrl) ?? 'another page'}. It can only check a page that opens by its address.`,
            );
        }
        const scores = readScores(result, minimums);
        testInfo.annotations.push({
            type: 'lighthouse',
            description: scoreSummary(scores, device),
        });
        await testInfo.attach('lighthouse.json', {
            body: JSON.stringify({ url: shownUrl, device, scores }, null, 2),
            contentType: 'application/json',
        });
        if (fullReport === true) {
            await testInfo.attach('lighthouse.html', { body: report, contentType: 'text/html' });
        }
        const failing = scores.filter(isTooLow);
        if (failing.length > 0) {
            throw new Error(scoreMessage(failing, shownUrl, device));
        }
    }
}
