import { defineConfig } from '@playwright/test';

/** The address of the API, and of a second project when a test needs one. */
const URLS = [process.env['CLEAN_UP_URL'] ?? '', process.env['CLEAN_UP_OTHER_URL'] ?? []].flat();

/**
 * Runs `clean-up.cases.ts`, some of whose tests fail or never end on purpose. `clean-up.spec.ts`
 * starts it in other processes, each in a folder and with a server of its own.
 */
export default defineConfig<{ apiBaseUrls: { team: string } }>({
    testDir: '.',
    testMatch: 'clean-up.cases.ts',
    outputDir: process.env['CLEAN_UP_OUTPUT'] ?? 'test-results',
    retries: 0,
    workers: 1,
    reporter: 'list',
    projects: URLS.map((url) => ({
        name: url,
        use: { browserName: 'chromium', baseURL: url, apiBaseUrls: { team: url } },
    })),
});
