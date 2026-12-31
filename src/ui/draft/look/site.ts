// Opens a site for `draft` where there is no Playwright config to open it with, as in a Python project.

import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isBrowser, unknownBrowser, type TBrowser } from '../../../browsers/names.ts';
import { findConfigFile, quote } from '../../../generate/index.ts';

/** The config, in its temporary folder. */
const CONFIG_FILE = 'playwright.config.mjs';

/**
 * A site, and how to open it.
 *
 * @internal
 */
export interface ISite {
    /** Where it is, or `undefined` when every address is a whole one. */
    readonly baseURL: string | undefined;
    /** The browser. */
    readonly browser: TBrowser;
    /** The absolute path of a login that Playwright saved. */
    readonly storageState: string | undefined;
}

/**
 * The flags that decide how pages are opened, as typed.
 *
 * @internal
 */
export interface ISiteFlags {
    /** Where the site is. */
    readonly 'base-url'?: string | undefined;
    /** The browser to open it in. */
    readonly browser?: string | undefined;
    /** A login that Playwright saved. */
    readonly 'storage-state'?: string | undefined;
    /** The Playwright config. */
    readonly config?: string | undefined;
    /** The Playwright project. */
    readonly project?: string | undefined;
    /** Who opens the pages. */
    readonly identity?: string | undefined;
}

/**
 * Names the first flag that was given.
 *
 * @param flags - The flags.
 * @param names - Those to look for.
 * @returns The flag, or `undefined` when none of them was.
 */
function firstGiven(flags: ISiteFlags, names: readonly (keyof ISiteFlags)[]): string | undefined {
    const name = names.find((flag) => flags[flag] !== undefined);
    return name === undefined ? undefined : `--${name}`;
}

/**
 * Finds what is wrong with the address of a site.
 *
 * @param baseURL - The address as typed.
 * @returns The problem, or `undefined` when there is none.
 */
function baseUrlProblem(baseURL: string): string | undefined {
    const url = URL.canParse(baseURL) ? new URL(baseURL) : undefined;
    // The message leaves the address out, because it may have a password in it.
    return url !== undefined &&
        /^https?:$/u.test(url.protocol) &&
        url.username === '' &&
        url.password === ''
        ? undefined
        : '--base-url is the whole address of your site, without a user name or password, such as --base-url http://localhost:3000.';
}

/**
 * Finds what is wrong with the flags for a site without a config.
 *
 * @param flags - The flags.
 * @param addresses - The pages to open.
 * @param cwd - The project root.
 * @returns The problem, or `undefined` when there is none.
 */
function siteProblem(
    flags: ISiteFlags,
    addresses: readonly string[],
    cwd: string,
): string | undefined {
    const { 'base-url': baseURL, 'storage-state': storageState } = flags;
    const configOnly = firstGiven(flags, ['config', 'project', 'identity']);
    if (configOnly !== undefined) {
        return `${configOnly} needs a Playwright config, and none is used here. For a page behind a sign-in, give the login that Playwright saved with --storage-state.`;
    }
    if (baseURL === undefined && addresses.some((address) => !URL.canParse(address))) {
        return 'There is no Playwright config here, so say where your site is, such as --base-url http://localhost:3000.';
    }
    const problem = baseURL === undefined ? undefined : baseUrlProblem(baseURL);
    if (problem !== undefined) {
        return problem;
    }
    return storageState === undefined || existsSync(resolve(cwd, storageState))
        ? undefined
        : `${storageState}, which --storage-state names, is missing.`;
}

/**
 * Finds out whether pages are opened without the project's Playwright config: when it has none, or the
 * user says where the site is.
 *
 * @param flags - The flags.
 * @param addresses - The pages to open.
 * @param cwd - The project root.
 * @returns The site, `undefined` when the project's config is used, or what is wrong with the flags.
 *
 * @internal
 */
export function findSite(
    flags: ISiteFlags,
    addresses: readonly string[],
    cwd: string,
): ISite | string | undefined {
    const { 'base-url': baseURL, 'storage-state': storageState, browser = 'chromium' } = flags;
    const hasConfig = flags.config !== undefined || existsSync(resolve(cwd, findConfigFile(cwd)));
    if (baseURL === undefined && hasConfig) {
        const siteOnly = firstGiven(flags, ['browser', 'storage-state']);
        return siteOnly === undefined
            ? undefined
            : `${siteOnly} is for opening pages without your Playwright config. Give --base-url too, or leave it out.`;
    }
    const problem = siteProblem(flags, addresses, cwd);
    if (problem !== undefined) {
        return problem;
    }
    return isBrowser(browser)
        ? {
              baseURL,
              browser,
              storageState: storageState === undefined ? undefined : resolve(cwd, storageState),
          }
        : unknownBrowser(browser, '--browser');
}

/**
 * Renders the config that opens a site.
 *
 * @param site - The site.
 * @returns The file content.
 */
function renderConfig(site: ISite): string {
    const { baseURL, browser, storageState } = site;
    const use = { baseURL, storageState };
    return [
        // By its address, because nothing is installed beside this file.
        `import { defineConfig } from ${quote(import.meta.resolve('pw-booty-strap'))};`,
        '',
        `export default defineConfig(${JSON.stringify({ testDir: '.', browsers: [browser], use })});`,
        '',
    ].join('\n');
}

/**
 * Makes a Playwright config for a site, which exists only while it is used.
 *
 * @typeParam TResult - What the work gives.
 * @param site - The site.
 * @param work - What to do with the config, given its folder and its file.
 * @returns What the work gives.
 * @throws Whatever the work throws.
 *
 * @internal
 */
export async function withSiteConfig<TResult>(
    site: ISite,
    work: (folder: string, configFile: string) => Promise<TResult>,
): Promise<TResult> {
    // The real path, because on macOS the folder for temporary files is a link.
    const folder = await realpath(await mkdtemp(join(tmpdir(), 'pw-booty-strap-site-')));
    try {
        await writeFile(join(folder, 'package.json'), '{ "type": "module" }\n');
        await writeFile(join(folder, CONFIG_FILE), renderConfig(site));
        return await work(folder, CONFIG_FILE);
    } finally {
        await rm(folder, { recursive: true, force: true });
    }
}
