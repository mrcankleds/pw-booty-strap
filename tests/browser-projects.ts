import { devices } from '@playwright/test';
import { prepareFirefox } from './child-environment.ts';

prepareFirefox();

/** One project per supported browser, named after it, for the suites that run in all of them. */
export const BROWSER_PROJECTS = [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
];
