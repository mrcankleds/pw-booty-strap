import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { SUITE_REPORTER } from '../suite-reporter.ts';

/**
 * Specs for the typed API runtime. They import the registry that `generate-fixture.ts` writes to
 * `tests/api/.generated/` (run `bun run api:fixture` first) and talk to a local server.
 */
export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.ts',
    // The generated tests of the library API, which `generated-tests.spec.ts` runs.
    testIgnore: '**/.generated/**',
    retries: 0,
    outputDir: path.join(tmpdir(), 'pw-booty-strap-api-results'),
    timeout: 15_000,
    expect: { timeout: 3_000 },
    reporter: SUITE_REPORTER,
    projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
