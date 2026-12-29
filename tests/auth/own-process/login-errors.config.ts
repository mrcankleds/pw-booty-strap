import { defineConfig } from '@playwright/test';
import { BROWSER_PROJECTS } from '../../browser-projects.ts';

/**
 * Runs `login-errors.cases.ts`, whose tests all fail on purpose. `login-errors.spec.ts` starts it
 * in another process and reads the errors that a user would see.
 */
export default defineConfig({
    testDir: '.',
    testMatch: 'login-errors.cases.ts',
    outputDir: process.env['LOGIN_ERRORS_OUTPUT'] ?? 'test-results',
    retries: 0,
    workers: 1,
    // Every test runs into it, so it is short; a slow CI machine needs time to start the browser.
    timeout: process.env['CI'] === undefined ? 4_000 : 10_000,
    reporter: 'json',
    projects: BROWSER_PROJECTS,
});
