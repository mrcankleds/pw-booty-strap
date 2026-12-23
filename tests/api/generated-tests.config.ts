import { defineConfig } from '@playwright/test';

/**
 * Runs the generated tests of the library API. `generated-tests.spec.ts` starts it in other
 * processes, each with a server and a folder of its own.
 */
export default defineConfig<{ apiBaseUrls: { library: string } }>({
    testDir: '.generated/crud/generated',
    outputDir: process.env['LIBRARY_OUTPUT'] ?? 'test-results',
    fullyParallel: true,
    retries: 0,
    workers: 2,
    reporter: 'json',
    use: { apiBaseUrls: { library: process.env['LIBRARY_URL'] ?? '' } },
});
