import { defineConfig } from '../../src/index.ts';

/** How many projects run the same tests at the same time. */
const PROJECTS = Number(process.env['LIBRARY_PROJECTS'] ?? 1);

/**
 * Runs the generated tests of the library API. `generated-tests.spec.ts` starts it in other
 * processes, each with a server and a folder of its own.
 */
export default defineConfig<{ apiBaseUrls: { library: string } }>({
    testDir: '.generated/crud/generated',
    outputDir: process.env['LIBRARY_OUTPUT'] ?? 'test-results',
    fullyParallel: true,
    retries: 0,
    workers: Math.max(2, PROJECTS),
    projects: Array.from({ length: PROJECTS }, (_, index) => ({
        name: `project-${String(index)}`,
    })),
    reporter: 'json',
    apiOptions: { allowPermanent: process.env['LIBRARY_IS_THROWN_AWAY'] === 'true' },
    use: { apiBaseUrls: { library: process.env['LIBRARY_URL'] ?? '' } },
});
