import { defineConfig } from '@playwright/test';

/**
 * Runs `clean-up.cases.ts`, some of whose tests fail or never end on purpose. `clean-up.spec.ts`
 * starts it in other processes, each in a folder and with a server of its own.
 */
export default defineConfig({
    testDir: '.',
    testMatch: 'clean-up.cases.ts',
    outputDir: process.env['CLEAN_UP_OUTPUT'] ?? 'test-results',
    retries: 0,
    workers: 1,
    reporter: 'list',
    projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
