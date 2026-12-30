// Runs Lighthouse in a Chromium of its own, with the login of the test.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type BrowserContext, type LaunchOptions } from '@playwright/test';
import { RESTORE_SESSION } from '../../lib/session-storage.ts';
import { readDebuggingPort } from './debugging-port.ts';
import type { ILighthouseResult } from './scores.ts';

/** The package that does the checking. */
const LIGHTHOUSE_PACKAGE = 'lighthouse';

/** The argument that lets Lighthouse connect to a browser. */
const PORT_ARGUMENT = '--remote-debugging-port';

/** What a browser remembers of a visitor. */
type TStorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

/** What to check, and how. */
interface ILighthouseRun {
    /** The address of the page. */
    readonly url: string;
    /** Lighthouse's names of the scores. */
    readonly categories: readonly string[];
    /** Whether to check the page as a phone shows it. */
    readonly isMobile: boolean;
    /** The cookies and stored values of the visitor. */
    readonly storageState: TStorageState;
    /** The `launchOptions` of the config. */
    readonly launchOptions: LaunchOptions;
}

/**
 * What Lighthouse found.
 *
 * @internal
 */
export interface ILighthouseOutcome {
    /** The scores and what they are made of. */
    readonly result: ILighthouseResult;
    /** The address that the browser ended up at. */
    readonly finalUrl: string;
    /** Lighthouse's own report, as HTML. */
    readonly report: string;
}

/**
 * Loads Lighthouse, which only projects that use it have.
 *
 * @returns The module.
 * @throws An `Error` that says what to install when it is missing.
 */
async function loadLighthouse() {
    try {
        return await import('lighthouse');
    } catch (error: unknown) {
        if (error instanceof Error && error.message.includes(`'${LIGHTHOUSE_PACKAGE}'`)) {
            throw new Error(
                `Lighthouse checks need ${LIGHTHOUSE_PACKAGE}. Install it with \`npm install --save-dev ${LIGHTHOUSE_PACKAGE}\`, or leave the checks out.`,
                { cause: error },
            );
        }
        throw error;
    }
}

/**
 * Gives a browser the cookies and stored values of the visitor, so that pages behind a sign-in open.
 *
 * @param context - The browser.
 * @param state - What the visitor's browser remembers.
 */
async function copyLogin(context: BrowserContext, state: TStorageState): Promise<void> {
    await context.addCookies(state.cookies);
    const page = await context.newPage();
    // Nothing is asked of the site, because values can only be stored from a page of its origin.
    await page.route('**/*', async (route) =>
        route.fulfill({ contentType: 'text/html', body: '' }),
    );
    for (const { origin, localStorage } of state.origins) {
        await page.goto(origin);
        await page.evaluate((entries) => {
            const { localStorage: storage } = globalThis as unknown as {
                /** The values that the browser keeps for the origin. */
                readonly localStorage: {
                    /** Stores a value. */
                    readonly setItem: (name: string, value: string) => void;
                };
            };
            for (const { name, value } of entries) {
                storage.setItem(name, value);
            }
        }, localStorage);
    }
    await page.close();
    // Does nothing unless the login was saved with its `sessionStorage`.
    await context.addInitScript(RESTORE_SESSION);
}

/**
 * Runs Lighthouse on a page.
 *
 * @param run - What to check, and how.
 * @returns What it found.
 * @throws An `Error` when Lighthouse is not installed, or cannot load the page.
 *
 * @internal
 */
export async function runLighthouse(run: ILighthouseRun): Promise<ILighthouseOutcome> {
    const { default: lighthouse, defaultConfig, desktopConfig } = await loadLighthouse();
    const folder = await mkdtemp(path.join(tmpdir(), 'pb-lighthouse-'));
    try {
        const { args = [], ...launchOptions } = run.launchOptions;
        const context = await chromium.launchPersistentContext(folder, {
            ...launchOptions,
            args: [
                ...args.filter((argument) => !argument.startsWith(PORT_ARGUMENT)),
                // The browser chooses a free port, so tests can run side by side.
                `${PORT_ARGUMENT}=0`,
            ],
        });
        try {
            await copyLogin(context, run.storageState);
            const found = await lighthouse(
                run.url,
                {
                    port: await readDebuggingPort(folder),
                    logLevel: 'silent',
                    output: 'html',
                    onlyCategories: [...run.categories],
                    // It would sign the visitor out.
                    disableStorageReset: true,
                },
                run.isMobile ? defaultConfig : desktopConfig,
            );
            const problem = found?.lhr.runtimeError;
            if (found === undefined || problem !== undefined) {
                throw new Error(
                    `Lighthouse could not check the page: ${problem?.message ?? 'it gave no result.'}`,
                );
            }
            return {
                result: found.lhr,
                finalUrl: found.lhr.finalDisplayedUrl,
                report: [found.report].flat().join('\n'),
            };
        } finally {
            await context.close();
        }
    } finally {
        // Windows keeps files locked for a moment after a browser has closed.
        await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
}
