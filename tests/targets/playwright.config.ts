import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { SUITE_REPORTER } from '../suite-reporter.ts';

/**
 * Real-world target suite: drives pinned, third-party pages (W3C APG examples, TodoMVC, and the
 * whole pages in `sites/`) and component libraries (`libraries/`), served from the local cache. Run `node tests/targets/harness/fetch.ts` first; no network is needed afterwards.
 */
export default defineConfig({
    testDir: '.',
    testMatch: '**/*.spec.ts',
    globalSetup: './harness/global-setup.ts',
    retries: 0,
    outputDir: path.join(tmpdir(), 'pw-booty-strap-targets-results'),
    timeout: 20_000,
    expect: { timeout: 3_000 },
    reporter: SUITE_REPORTER,
    use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' },
    projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
