import { defineConfig } from '@playwright/test';
import { BROWSER_PROJECTS } from '../../browser-projects.ts';

/** Runs `no-browser.cases.ts`. `no-browser.spec.ts` starts it where no browser is installed. */
export default defineConfig({
    testDir: '.',
    testMatch: 'no-browser.cases.ts',
    outputDir: process.env['NO_BROWSER_OUTPUT'] ?? 'test-results',
    retries: 0,
    workers: 1,
    reporter: 'list',
    projects: BROWSER_PROJECTS,
});
