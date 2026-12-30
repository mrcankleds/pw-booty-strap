import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { BROWSER_PROJECTS } from '../browser-projects.ts';
import { SUITE_REPORTER } from '../suite-reporter.ts';

/** Real-browser specs for the page-object base classes. Offline: pages come from `setContent`. */
export default defineConfig({
    testDir: '.',
    retries: 0,
    // Keep artefacts out of the working tree.
    outputDir: path.join(tmpdir(), 'pw-booty-strap-pom-results'),
    timeout: 15_000,
    // Pages are static `setContent` markup, so a short expect timeout only shortens the tests
    // that assert a failure; timing-dependent tests pass their own timeout. CI machines are slower.
    expect: { timeout: process.env['CI'] === undefined ? 1_000 : 3_000 },
    reporter: SUITE_REPORTER,
    // The Tab key leaves out links in WebKit, so the keyboard test is skipped there.
    projects: BROWSER_PROJECTS.map((project) => ({
        ...project,
        testIgnore:
            project.name === 'webkit' ? '**/keyboard.spec.ts' : '**/keyboard-webkit.spec.ts',
    })),
});
