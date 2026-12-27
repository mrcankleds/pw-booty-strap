import type { ReporterDescription } from '@playwright/test';

/**
 * How the suites report. On GitHub, each failure is also shown on the page of the run, because the log
 * can only be downloaded once every job has finished.
 */
export const SUITE_REPORTER: ReporterDescription[] =
    process.env['GITHUB_ACTIONS'] === undefined ? [['list']] : [['list'], ['github']];
