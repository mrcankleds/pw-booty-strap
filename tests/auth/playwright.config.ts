import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { BROWSER_PROJECTS } from '../browser-projects.ts';
import { SUITE_REPORTER } from '../suite-reporter.ts';

/**
 * Specs for identities (`withIdentities`, `apiAs`, `uiLogin`). They talk to a local server and
 * a local fake OAuth provider on 127.0.0.1 and need no network. Run with `bun run test:auth`.
 */
export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.ts',
    retries: 0,
    // The spec runs a server and a fake provider per worker, and checks that a UI login is reused.
    workers: 1,
    outputDir: path.join(tmpdir(), 'pw-booty-strap-auth-results'),
    timeout: 20_000,
    expect: { timeout: 3_000 },
    reporter: SUITE_REPORTER,
    projects: BROWSER_PROJECTS,
});
