import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { BROWSER_PROJECTS } from '../../browser-projects.ts';

const OUTPUT = process.env['LOGIN_SECRETS_OUTPUT'] ?? 'test-results';

/**
 * Runs `login-secrets.cases.ts` with everything recorded that Playwright can record.
 * `login-secrets.spec.ts` starts it in another process and searches what it leaves behind.
 */
export default defineConfig({
    testDir: '.',
    testMatch: 'login-secrets.cases.ts',
    outputDir: join(OUTPUT, 'results'),
    retries: 0,
    workers: 1,
    timeout: 15_000,
    reporter: [
        ['json', { outputFile: join(OUTPUT, 'report.json') }],
        ['blob', { outputDir: join(OUTPUT, 'blob') }],
        ['list', { printSteps: true }],
    ],
    use: { trace: 'on', screenshot: 'on', video: 'on' },
    projects: BROWSER_PROJECTS,
});
